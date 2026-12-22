/**
 * Read directly from the env var, not `payload.config.serverURL` — that
 * config field is deliberately left unset (see `payload.config.ts`): setting
 * it flips every upload's `url` field from relative to absolute app-wide,
 * which needs its own `next.config.ts` changes and has a documented history
 * of unrelated Payload bugs (redirect loops, doubled origins). Magic links
 * are the one place an absolute origin is actually needed, so they read the
 * env var here instead of leaking that need into the global config.
 */
export const getServerURL = (): string => {
  const raw = process.env.PAYLOAD_PUBLIC_SERVER_URL
  // The fallback is for dev only: in production a missing value would send every
  // emailed link to localhost. Deliberately not checked at import time, since
  // `next build` runs with NODE_ENV=production and without the variable.
  if (!raw && process.env.NODE_ENV !== 'production') return 'http://localhost:3000'
  try {
    const url = new URL(raw ?? '')
    if (/^https?:$/.test(url.protocol)) return url.origin
  } catch {
    // not a URL: falls through to the error below
  }
  throw new Error(`PAYLOAD_PUBLIC_SERVER_URL must be an absolute http(s) URL, got "${raw ?? ''}"`)
}
