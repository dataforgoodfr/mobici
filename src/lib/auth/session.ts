import { parseCookies } from 'payload'
import type { Payload, PayloadRequest, Where } from 'payload'

import { authCookie } from '@/lib/auth/cookies'
import { hashToken, newToken } from '@/lib/auth/tokens'
import type { Account, AccountSession } from '@/payload-types'

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 180 // six months

const COOKIE_NAME = 'account-token'

/** Throws if a session survives: Payload's bulk delete only reports its failures. */
export const deleteSessions = async (
  payload: Payload,
  where: Where,
  req?: PayloadRequest,
): Promise<void> => {
  const { errors } = await payload.delete({ collection: 'account-sessions', where, req })
  if (errors.length > 0) {
    throw new Error(`Could not delete account sessions: ${errors.map((e) => e.message).join(', ')}`)
  }
}

/** What an OIDC session keeps to be refreshed and ended with the provider's. */
export type OidcSessionData = Pick<
  AccountSession,
  'oidcSid' | 'idToken' | 'refreshToken' | 'accessTokenExpiresAt'
>

/**
 * Opens a session and returns its raw token, which is stored nowhere. How the
 * token travels (a cookie on the web) is the caller's business.
 */
export const createAccountSession = async (
  req: PayloadRequest,
  accountId: number,
  method: AccountSession['method'],
  { lifetime = SESSION_TTL_SECONDS, oidc }: { lifetime?: number; oidc?: OidcSessionData } = {},
): Promise<string> => {
  const now = Date.now()

  await req.payload.delete({
    collection: 'account-sessions',
    where: {
      and: [
        { account: { equals: accountId } },
        { expiresAt: { less_than_equal: new Date(now).toISOString() } },
      ],
    },
    req,
  })

  const token = newToken()
  await req.payload.create({
    collection: 'account-sessions',
    data: {
      account: accountId,
      tokenHash: hashToken(token),
      method,
      expiresAt: new Date(now + lifetime * 1000).toISOString(),
      ...oidc,
    },
    req,
  })
  return token
}

/** The session behind a raw token, its account populated; `null` if unknown or expired. */
export const findSession = async (
  payload: Payload,
  token: string,
): Promise<(AccountSession & { account: Account }) | null> => {
  const { docs } = await payload.find({
    collection: 'account-sessions',
    where: {
      and: [
        { tokenHash: { equals: hashToken(token) } },
        { expiresAt: { greater_than: new Date().toISOString() } },
      ],
    },
    depth: 1,
    limit: 1,
    pagination: false,
  })
  const session = docs[0]
  return session && typeof session.account === 'object'
    ? { ...session, account: session.account }
    : null
}

/** Revokes a session: the token stops working everywhere, not just in this browser. */
export const deleteAccountSession = (payload: Payload, token: string): Promise<void> =>
  deleteSessions(payload, { tokenHash: { equals: hashToken(token) } })

/**
 * Call it when a new cookie replaces this browser's session: nobody could sign the
 * old one out afterwards. A failure must not undo a sign-in that worked.
 */
export const revokePreviousSession = async (req: PayloadRequest): Promise<void> => {
  const token = readSessionToken(req.headers)
  if (!token) return
  await deleteAccountSession(req.payload, token).catch((err) =>
    req.payload.logger.error({ err, msg: 'Could not revoke the previous session' }),
  )
}

/** Signs an account out of every device. */
export const deleteAllAccountSessions = (
  req: PayloadRequest,
  accountId: number | string,
): Promise<void> => deleteSessions(req.payload, { account: { equals: accountId } }, req)

export const accountSessionCookie = (token: string, lifetime = SESSION_TTL_SECONDS): string =>
  authCookie(COOKIE_NAME, token, lifetime)

/** Only clears the browser's copy: call `deleteAccountSession` too. */
export const clearAccountSessionCookie = (): string => authCookie(COOKIE_NAME, '', 0)

export const readSessionToken = (headers: Headers): string | null =>
  parseCookies(headers).get(COOKIE_NAME) || null
