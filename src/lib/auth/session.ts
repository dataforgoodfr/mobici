import { generateCookie, parseCookies } from 'payload'
import type { Payload, PayloadRequest, Where } from 'payload'

import { hashToken, newToken } from '@/lib/auth/tokens'
import type { Account, AccountSession } from '@/payload-types'

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 180 // six months

const COOKIE_NAME = 'account-token'

const isProduction = process.env.NODE_ENV === 'production'

/** Throws if a session survives: Payload's bulk delete only reports its failures. */
const deleteSessions = async (
  payload: Payload,
  where: Where,
  req?: PayloadRequest,
): Promise<void> => {
  const { errors } = await payload.delete({ collection: 'account-sessions', where, req })
  if (errors.length > 0) {
    throw new Error(`Could not delete account sessions: ${errors.map((e) => e.message).join(', ')}`)
  }
}

/**
 * Opens a session and returns its raw token, which is stored nowhere. How the
 * token travels (a cookie on the web) is the caller's business.
 */
export const createAccountSession = async (
  req: PayloadRequest,
  accountId: number,
  method: AccountSession['method'],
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
      expiresAt: new Date(now + SESSION_TTL_SECONDS * 1000).toISOString(),
    },
    req,
  })
  return token
}

/** The account a raw session token belongs to, or `null` if it is unknown or expired. */
export const findAccountByToken = async (
  payload: Payload,
  token: string,
): Promise<Account | null> => {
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
  const account = docs[0]?.account
  return account && typeof account === 'object' ? account : null
}

/** Revokes a session: the token stops working everywhere, not just in this browser. */
export const deleteAccountSession = (payload: Payload, token: string): Promise<void> =>
  deleteSessions(payload, { tokenHash: { equals: hashToken(token) } })

/** Signs an account out of every device. */
export const deleteAllAccountSessions = (
  req: PayloadRequest,
  accountId: number | string,
): Promise<void> => deleteSessions(req.payload, { account: { equals: accountId } }, req)

const cookie = (value: string, lifetime: { maxAge: number } | { expires: Date }): string =>
  generateCookie<false>({
    name: COOKIE_NAME,
    value,
    httpOnly: true,
    path: '/',
    sameSite: 'Lax',
    secure: isProduction,
    ...lifetime,
    returnCookieAsObject: false,
  })

export const accountSessionCookie = (token: string): string =>
  cookie(token, { maxAge: SESSION_TTL_SECONDS })

/** Only clears the browser's copy: call `deleteAccountSession` too. */
export const clearAccountSessionCookie = (): string => cookie('', { expires: new Date(0) })

export const readSessionToken = (headers: Headers): string | null =>
  parseCookies(headers).get(COOKIE_NAME) || null
