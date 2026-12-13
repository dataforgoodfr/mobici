import type { Endpoint, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import {
  consumeMagicLink,
  deadLinkRedirect,
  getServerURL,
  sendMagicLink,
  wasMagicLinkJustSent,
} from '@/lib/magicLink'
import { MAX_EMAIL_LENGTH, MAX_PSEUDO_LENGTH } from '@/lib/limits'
import { isLocale, type Locale, PUBLIC_LOCALES } from '@/lib/locale'
import type { MagicLink } from '@/payload-types'

export const readLang = (value: unknown): (typeof PUBLIC_LOCALES)[number] =>
  typeof value === 'string' && isLocale(value) ? value : 'fr'

/**
 * `req.data` is only auto-populated for Payload's *internal* endpoints —
 * `wrapInternalEndpoints` (`node_modules/payload/dist/utilities/wrapInternalEndpoints.js`)
 * runs `addDataAndFileToRequest` around the built-in `/login`, `/logout`, …
 * handlers specifically, and custom `collection.endpoints` entries (these)
 * are never wrapped that way. Parse the body directly instead.
 */
export const readJsonBody = async (req: PayloadRequest): Promise<Record<string, unknown>> => {
  try {
    return (await req.json?.()) ?? {}
  } catch {
    return {}
  }
}

// Simultaneous requests would all pass the row count, so one per email is handled at a time.
// shortcut: held in this process, use a database lock when running several instances.
const inFlight = new Set<string>()

// An explicit refusal: answering « link-sent » would silently drop the pending action.
const tooSoon = () =>
  Response.json(
    { error: "Un lien vient d'être envoyé, réessaie dans une minute." },
    { status: 429 },
  )

/**
 * THE « anonymous visitor gets a link » path, shared by all three endpoints
 * that end that way: « Se connecter » (below), « Je signe la pétition »
 * (`signPetition.ts`) and « J'ai interpellé » (`submitInterpellation.ts`).
 * Each of them reads the same two fields off the body, rejects the same two
 * ways, and hands back the same envelope — so the identity-collection rules
 * live here rather than in three near-copies that can drift apart.
 *
 * Returns a ready `Response` for every outcome, error or not: the callers'
 * remaining job is to decide the intent, which is the only thing that actually
 * differs between them.
 *
 * The email always goes out (via whatever `payload.config.email` adapter is
 * configured — see `src/lib/email.ts`, which in dev logs the full body, link
 * included, to the console). Outside production the response ALSO carries the
 * raw token, so e2e tests can jump straight to the confirm page
 * without a real inbox; no modal ever reads it, and a human developer copies
 * the link from the terminal like anyone else.
 */
export const issueMagicLink = async (
  req: PayloadRequest,
  {
    body,
    lang,
    intent,
  }: { body: Record<string, unknown>; lang: Locale; intent?: MagicLink['intent'] },
): Promise<Response> => {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  // Required even when only signing in: the link may create the account, and
  // `citizens.pseudo` is the only name a citizen is ever displayed under.
  const pseudo = typeof body.pseudo === 'string' ? body.pseudo.trim() : ''

  if (!email) {
    return Response.json({ error: 'Une adresse email est requise.' }, { status: 400 })
  }

  if (!pseudo) {
    return Response.json({ error: 'Un pseudo est requis.' }, { status: 400 })
  }

  // Checked here, not left to the collections: those only run at redemption,
  // after the email has gone out.
  if (email.length > MAX_EMAIL_LENGTH) {
    return Response.json({ error: 'Cette adresse email ne semble pas valide.' }, { status: 400 })
  }

  if (pseudo.length > MAX_PSEUDO_LENGTH) {
    return Response.json(
      { error: `Ton pseudo est trop long (${MAX_PSEUDO_LENGTH} caractères maximum).` },
      { status: 400 },
    )
  }

  if (inFlight.has(email)) return tooSoon()
  inFlight.add(email)

  let rawToken: string
  try {
    if (await wasMagicLinkJustSent(req, email)) return tooSoon()
    rawToken = await sendMagicLink(req, { email, pseudo, lang, intent })
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: 'Cette adresse email ne semble pas valide.' }, { status: 400 })
    }
    throw error
  } finally {
    inFlight.delete(email)
  }

  return Response.json({
    status: 'link-sent',
    email,
    ...(process.env.NODE_ENV !== 'production' ? { devToken: rawToken } : {}),
  })
}

/** Requests a plain sign-in link — no pending action attached. */
export const requestMagicLink: Endpoint = {
  path: '/magic-link',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    const body = await readJsonBody(req)
    return issueMagicLink(req, { body, lang: readLang(body.lang) })
  },
}

/**
 * Redeems the token POSTed by the confirm page. The destination comes from the
 * row, never from this request; a failure lands on the home with a
 * `?magicLink=…` flag, which `MagicLinkNotice` turns into a message.
 */
export const confirmMagicLink: Endpoint = {
  path: '/magic-link/verify',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    // Login CSRF: SameSite=Lax doesn't stop a cross-site form from signing a
    // visitor into an attacker's account. `Sec-Fetch-Site` also covers www
    // redirects and `Origin: null`; `Origin` covers older browsers.
    const sameOrigin =
      req.headers.get('sec-fetch-site') === 'same-origin' ||
      req.headers.get('origin') === new URL(getServerURL()).origin
    if (!sameOrigin) {
      return new Response('Forbidden', { status: 403 })
    }

    const form = await req.formData?.().catch(() => null)
    const token = form?.get('token')
    const lang = readLang(form?.get('lang'))

    const result = typeof token === 'string' && token ? await consumeMagicLink(req, token) : null

    const destination = result?.redirectTo ?? (await deadLinkRedirect(req, token, lang))

    const headers = new Headers({ Location: `${getServerURL()}${destination}` })
    if (result) headers.append('Set-Cookie', result.cookie)
    return new Response(null, { status: 303, headers })
  },
}
