import { sql } from 'drizzle-orm'
import type { PayloadRequest } from 'payload'

import { findOrCreateVerifiedAccount } from '@/lib/auth/account'
import { performPendingAction } from '@/lib/auth/pendingAction'
import { createAccountSession } from '@/lib/auth/session'
import { hashToken, newToken } from '@/lib/auth/tokens'
import { getDb } from '@/lib/db'
import { isLocale, type Locale } from '@/lib/locale'
import { getServerURL } from '@/lib/serverURL'
import type { Account, MagicLink } from '@/payload-types'

const MAGIC_LINK_TTL_MS = 30 * 60 * 1000 // 30 min
const MAGIC_LINK_THROTTLE_MS = 60 * 1000 // one link per email in this window

/**
 * Issues a magic link and returns its raw token, which is stored nowhere: only
 * its hash is.
 */
export const createMagicLink = async (
  req: PayloadRequest,
  {
    email,
    pseudo,
    lang,
    intent,
  }: { email: string; pseudo: string; lang: Locale; intent?: MagicLink['intent'] },
): Promise<{ rawToken: string; expiresAt: Date }> => {
  const rawToken = newToken()
  const tokenHash = hashToken(rawToken)
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS)

  // Known now but needed at redemption, so they travel in the row. `lang` is
  // also part of the redirect target, which must never come from the request.
  const resolvedIntent: MagicLink['intent'] = {
    type: intent?.type ?? 'login',
    payload: { ...(intent?.payload as Record<string, unknown> | undefined), pseudo, lang },
  }

  await req.payload.create({
    collection: 'magic-links',
    data: { email, tokenHash, expiresAt: expiresAt.toISOString(), intent: resolvedIntent },
    req,
  })

  return { rawToken, expiresAt }
}

/**
 * Whether this email got a link too recently to be sent another. A plain count:
 * simultaneous requests can both pass it.
 */
export const wasMagicLinkJustSent = async (
  req: PayloadRequest,
  email: string,
): Promise<boolean> => {
  const { totalDocs } = await req.payload.count({
    collection: 'magic-links',
    where: {
      email: { equals: email },
      createdAt: { greater_than: new Date(Date.now() - MAGIC_LINK_THROTTLE_MS).toISOString() },
    },
    req,
  })
  return totalDocs > 0
}

/**
 * The only thing that differs between the flows: the email's subject and first
 * line, and the confirm page's title when it is not the subject.
 */
const INTENT_COPY: Record<
  MagicLink['intent']['type'],
  { subject: string; lead: string; title?: string }
> = {
  login: {
    subject: 'Ton lien de connexion mobici',
    title: 'Confirme ta connexion à mobici',
    lead: 'Ouvre ce lien puis clique sur « Confirmer » pour te connecter à mobici',
  },
  'petition-signature': {
    subject: 'Confirme ta signature',
    lead: 'Ouvre ce lien puis clique sur « Confirmer » pour valider ta signature',
  },
  'interpellation-submission': {
    subject: 'Confirme ton interpellation',
    lead: 'Ouvre ce lien puis clique sur « Confirmer » pour valider ton interpellation',
  },
}

const emailCopy = (intent: MagicLink['intent'], verifyURL: string) => {
  const { subject, lead } = INTENT_COPY[intent.type]
  return {
    subject,
    text: `${lead} (valable 30 minutes) :\n\n${verifyURL}\n\nSi tu n'es pas à l'origine de cette demande, ignore ce message.`,
  }
}

/**
 * Issues a magic link AND emails it, so the verify URL is built in one place.
 * Every flow that needs one reaches this through `issueMagicLink`
 * (`endpoints/auth/magicLink.ts`), which owns the HTTP side — the body fields, the
 * error responses and the envelope — whatever the pending action is.
 *
 * Returns the raw token. Whether to *also* hand it back over HTTP (the
 * dev/e2e shortcut) stays an endpoint decision, not one made here.
 */
export const sendMagicLink = async (
  req: PayloadRequest,
  {
    email,
    pseudo,
    lang,
    intent,
  }: { email: string; pseudo: string; lang: Locale; intent?: MagicLink['intent'] },
): Promise<string> => {
  const { rawToken } = await createMagicLink(req, { email, pseudo, lang, intent })

  const verifyURL = `${getServerURL()}/${lang}/connexion/confirmer?token=${encodeURIComponent(rawToken)}`

  try {
    await req.payload.sendEmail({
      to: email,
      ...emailCopy(intent ?? { type: 'login' }, verifyURL),
    })
  } catch (error) {
    // A link that never left must not throttle the retry.
    await req.payload.db
      .deleteMany({
        collection: 'magic-links',
        where: { tokenHash: { equals: hashToken(rawToken) } },
        req,
      })
      .catch(() => {}) // the send error is the one worth reporting
    throw error
  }

  return rawToken
}

/** Reads back the `{ pseudo, lang }` that `createMagicLink` stored in the intent. */
const pendingLoginPayload = (intent: MagicLink['intent']): { pseudo?: string; lang: Locale } => {
  const value = intent.payload
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { lang: 'fr' }
  const record = value as Record<string, unknown>
  return {
    pseudo: typeof record.pseudo === 'string' ? record.pseudo : undefined,
    lang: typeof record.lang === 'string' && isLocale(record.lang) ? record.lang : 'fr',
  }
}

/**
 * Atomically claims a magic link. Returns `true` to a single caller, even when
 * several try at the same moment.
 *
 * Reads the returned rows rather than a « rows affected » count, whose shape
 * depends on the Postgres driver.
 */
const claimMagicLink = async (req: PayloadRequest, id: number | string): Promise<boolean> => {
  const result = await getDb(req).execute(
    sql`UPDATE magic_links SET used_at = ${new Date().toISOString()} WHERE id = ${id} AND used_at IS NULL RETURNING id`,
  )
  const rows = Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows
  return Boolean(rows?.length)
}

/** The link a raw token points at, redeemable or not. Writes nothing. */
const findLink = async (req: PayloadRequest, rawToken: string) => {
  const { docs } = await req.payload.find({
    collection: 'magic-links',
    where: { tokenHash: { equals: hashToken(rawToken) } },
    limit: 1,
    req,
  })
  return docs[0] as MagicLink | undefined
}

/** The same, only if it is still redeemable. */
const findUsableLink = async (req: PayloadRequest, rawToken: string) => {
  const link = await findLink(req, rawToken)
  return link && !link.usedAt && new Date(link.expiresAt) >= new Date() ? link : null
}

/**
 * Where a link that cannot be redeemed lands. A used one is told apart: asking
 * that citizen to start again would count a repeatable interpellation twice.
 */
export const deadLinkRedirect = async (
  req: PayloadRequest,
  rawToken: unknown,
  lang: Locale,
): Promise<string> => {
  const link = typeof rawToken === 'string' && rawToken ? await findLink(req, rawToken) : undefined
  return `/${lang}?magicLink=${link?.usedAt ? 'used' : 'expired'}`
}

/** `jeanne@exemple.org` → `j•••@exemple.org` : enough to recognise one's own address. */
export const maskEmail = (email: string): string => email.replace(/^(.).*(?=@)/u, '$1•••')

/**
 * Read-only. The email lets a citizen spot a link to someone else's account;
 * masked, as scanners see it too.
 */
export const peekMagicLink = async (
  req: PayloadRequest,
  rawToken: string,
): Promise<{ title: string; maskedEmail: string } | null> => {
  const link = await findUsableLink(req, rawToken)
  if (!link) return null
  const { subject, title = subject } = INTENT_COPY[link.intent.type]
  return { title, maskedEmail: maskEmail(link.email) }
}

/**
 * Redeems a raw token: validates it, claims it (single-use), finds-or-creates
 * the account, opens a session, and performs whatever action the link
 * carried. Returns `null` for any invalid, expired, already-used, or unknown
 * token, so callers can treat them all as a dead link.
 */
export const consumeMagicLink = async (
  req: PayloadRequest,
  rawToken: string,
): Promise<{ account: Account; sessionToken: string; lang: Locale; redirectTo: string } | null> => {
  const link = await findUsableLink(req, rawToken)
  if (!link) return null

  // Every write goes after this line: whoever loses the claim stops here.
  if (!(await claimMagicLink(req, link.id))) return null

  const { pseudo: pendingPseudo, lang } = pendingLoginPayload(link.intent)

  const account = await findOrCreateVerifiedAccount(req, {
    email: link.email,
    pseudo: pendingPseudo,
  })
  if (!account) return null

  const sessionToken = await createAccountSession(req, account.id, 'magic-link')
  const redirectTo = await performPendingAction(req, link.intent, account, lang)

  return { account, sessionToken, lang, redirectTo }
}
