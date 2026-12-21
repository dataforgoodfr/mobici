import { createHash, randomBytes } from 'node:crypto'

import { sql } from 'drizzle-orm'
import type { PayloadRequest } from 'payload'

import { campaignPath } from '@/lib/campaigns'
import { createCitizenSession } from '@/lib/citizenSession'
import { getDb } from '@/lib/db'
import { isLocale, type Locale } from '@/lib/locale'
import { createSignatureOnce, hasSigned, readPendingSignature } from '@/lib/signatures'
import { createSubmission, readPendingSubmission } from '@/lib/submissions'
import type { Citizen, MagicLink } from '@/payload-types'

const MAGIC_LINK_TTL_MS = 30 * 60 * 1000 // 30 min — distinct from the 6-month session TTL
const MAGIC_LINK_THROTTLE_MS = 60 * 1000 // one link per email in this window

const hashToken = (rawToken: string): string => createHash('sha256').update(rawToken).digest('hex')

/**
 * Issues a magic link and returns the raw token to the caller. The raw value
 * is never persisted — only its SHA-256 (`magic-links.tokenHash`) is, "so a
 * leaked table must not grant anyone a session" (see the collection). The
 * environment-gated decision to also expose it in an HTTP response (the
 * dev/e2e shortcut) lives in `endpoints/magicLink.ts`, not here — this
 * function always returns it, regardless of environment.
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
  const rawToken = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(rawToken)
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS)

  // `pseudo` and `lang` are supplied now, at request time, but only consumed
  // later, at redemption time (`consumeMagicLink`, a separate call, possibly
  // minutes apart) — so they have to travel via the row, not a function
  // argument. `intent.payload` already exists for exactly this ("the pending
  // submission or signature, written once the link is confirmed"), so they
  // are merged into it whatever the intent type is, rather than every caller
  // having to remember to include them.
  //
  // Storing `lang` here (rather than trusting it back from the verify URL's
  // own query string) also means the *redirect target* on a successful
  // redemption never depends on request-controlled input — only the
  // already-`isLocale`-validated failure-path fallback still reads the query
  // string, because on an invalid/unknown token there is no row to read it
  // back from.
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
 * Read directly from the env var, not `payload.config.serverURL` — that
 * config field is deliberately left unset (see `payload.config.ts`): setting
 * it flips every upload's `url` field from relative to absolute app-wide,
 * which needs its own `next.config.ts` changes and has a documented history
 * of unrelated Payload bugs (redirect loops, doubled origins). Magic links
 * are the one place an absolute origin is actually needed, so they read the
 * env var here instead of leaking that need into the global config.
 */
export const getServerURL = (): string =>
  process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3000'

/**
 * The only thing that differs between the flows: the email's subject and first
 * line, and the confirm page's title when it is not the subject.
 */
const INTENT_COPY: Record<
  MagicLink['intent']['type'],
  { subject: string; lead: string; title?: string }
> = {
  login: {
    subject: 'Ton lien de connexion mobibi',
    title: 'Confirme ta connexion à mobibi',
    lead: 'Ouvre ce lien puis clique sur « Confirmer » pour te connecter à mobibi',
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
 * (`endpoints/magicLink.ts`), which owns the HTTP side — the body fields, the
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

/**
 * Reads back the `{ pseudo, lang }` stashed in an intent's payload, if any.
 * Every intent type carries them — they are supplied at request time and only
 * consumed at redemption time, whatever the pending action is.
 */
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
 * Atomically claims a magic link for single use. Returns `true` only for the
 * one caller that flips `used_at` from null — a concurrent second call on the
 * same token sees a non-null `used_at` in its own `WHERE` clause and updates
 * zero rows. Whoever loses the race performs no further writes: no second
 * session, and — once a later slice performs a submission/signature write
 * inside `consumeMagicLink` — no double-counted action from one click.
 *
 * `RETURNING id`, checked via the returned rows rather than a driver-specific
 * "rows affected" count, so this doesn't depend on the exact result shape a
 * given Postgres driver returns for `.execute()`.
 */
const claimMagicLink = async (req: PayloadRequest, id: number | string): Promise<boolean> => {
  const result = await getDb(req).execute(
    sql`UPDATE magic_links SET used_at = ${new Date().toISOString()} WHERE id = ${id} AND used_at IS NULL RETURNING id`,
  )
  const rows = Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows
  return Boolean(rows?.length)
}

/**
 * Runs the pending write only if the campaign still accepts it — the status was
 * checked when the link was requested, up to 30 minutes ago — and returns the
 * page to land on. That is built entirely from stored values (the campaign's own
 * slugs and the `lang` from the intent payload), never from the verify request,
 * which is what keeps this from being an open redirect.
 *
 * A missing or draft campaign has no public page, so those land on the home.
 */
const writeIfActive = async (
  req: PayloadRequest,
  collection: 'petitions' | 'interpellations',
  id: number,
  lang: Locale,
  write: () => Promise<'gone' | void>,
  alreadyDone?: () => Promise<boolean>,
): Promise<string> => {
  // `disableErrors` turns only « not found » into `null`: any other failure must
  // throw, not read as « closed ».
  const campaign = await req.payload.findByID({
    collection,
    id,
    depth: 1,
    disableErrors: true,
    req,
  })

  const organization = campaign?.organization
  const path =
    campaign && campaign.status !== 'draft' && typeof organization === 'object'
      ? campaignPath(lang, organization.slug, campaign.slug)
      : `/${lang}`

  if (campaign?.status !== 'active') {
    return (await alreadyDone?.()) ? path : `${path}?magicLink=closed`
  }

  const flag = await write()
  return flag ? `${path}?magicLink=${flag}` : path
}

/**
 * Performs the action the link was issued for, and returns where the citizen
 * should land. Called from `consumeMagicLink` only, on the far side of the
 * atomic claim — so a link that loses the single-use race performs no write,
 * and one click can never count twice.
 */
const performIntent = async (
  req: PayloadRequest,
  intent: MagicLink['intent'],
  citizen: Citizen,
  lang: Locale,
): Promise<string> => {
  const home = `/${lang}`

  // No « you just signed / just interpellated » flag on any of these URLs: a
  // campaign page is a pure function of what is stored, so a redemption, a
  // reload and a direct write all render the same thing. Only a write that did
  // not happen is flagged (`writeIfActive`).
  switch (intent.type) {
    case 'petition-signature': {
      const pending = readPendingSignature(intent.payload)
      if (!pending) return home

      // Already signed (from another device, since this link was requested) is
      // fine: the page shows the signed state itself. Any other failure must
      // propagate rather than land on a « merci » page with nothing written.
      return writeIfActive(
        req,
        'petitions',
        pending.petitionId,
        lang,
        async () => {
          await createSignatureOnce(req, citizen.id, pending)
        },
        () => hasSigned(req.payload, pending.petitionId, citizen.id),
      )
    }

    case 'interpellation-submission': {
      const pending = readPendingSubmission(intent.payload)
      if (!pending) return home

      // Nothing swallowed here, unlike the signature arm above: repeat
      // submissions for the same (citizen, target, channel) are legal, so
      // there is no duplicate rule to forgive — any error is a real one.
      return writeIfActive(req, 'interpellations', pending.campaignId, lang, async () => {
        // Deletable while the link is pending: only a submission blocks it.
        const target = await req.payload.findByID({
          collection: 'campaign-targets',
          id: pending.targetId,
          depth: 0,
          disableErrors: true,
          req,
        })
        if (!target) return 'gone'

        await createSubmission(req, citizen.id, pending)
      })
    }

    default:
      return home
  }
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
 * the citizen, establishes a session, and performs whatever action the link
 * carried. Returns `null` for any invalid, expired, already-used, or unknown
 * token — never throws for those cases, so callers can treat `null` uniformly
 * as "this link doesn't work any more".
 */
export const consumeMagicLink = async (
  req: PayloadRequest,
  rawToken: string,
): Promise<{ citizen: Citizen; cookie: string; lang: Locale; redirectTo: string } | null> => {
  const { payload } = req

  const link = await findUsableLink(req, rawToken)
  if (!link) return null

  // The atomic claim is the fix for the race above. Whoever loses it stops here.
  if (!(await claimMagicLink(req, link.id))) return null

  const { pseudo: pendingPseudo, lang } = pendingLoginPayload(link.intent)

  const { docs: existing } = await payload.find({
    collection: 'citizens',
    where: { email: { equals: link.email } },
    limit: 1,
    req,
  })
  let citizen: Citizen | undefined = existing[0]

  if (citizen) {
    // Only reachable when an admin pre-created this row (e.g. importing paper-petition signers)
    // with `emailVerified` left at its default `false` — a citizen created by the branch below is
    // always already verified, so this is the one place "verified" and "exists" diverge.
    if (!citizen.emailVerified) {
      citizen = await payload.update({
        collection: 'citizens',
        id: citizen.id,
        data: { emailVerified: true },
        req,
      })
    }
  } else {
    // `createMagicLink` takes a required `pseudo`, so a link that reaches
    // here without one in its payload predates that rule (or was written by
    // hand). Refuse rather than invent a public display name out of the
    // email — this is a « that link doesn't work any more » case, and the
    // 30-minute TTL means it stops being reachable on its own.
    if (!pendingPseudo) return null

    citizen = await payload.create({
      collection: 'citizens',
      // Verified by construction: this row exists only because a magic link
      // was just redeemed — no separate follow-up write needed.
      data: { email: link.email, pseudo: pendingPseudo, emailVerified: true },
      req,
    })
  }

  const cookie = await createCitizenSession(req, citizen.id)
  const redirectTo = await performIntent(req, link.intent, citizen, lang)

  return { citizen, cookie, lang, redirectTo }
}
