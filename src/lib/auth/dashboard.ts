import type { Payload } from 'payload'

import { getAuthConfig } from '@/lib/auth/config'
import { isOidcSessionAlive } from '@/lib/auth/oidcSession'
import { findSession, readSessionToken } from '@/lib/auth/session'
import type { Account } from '@/payload-types'

/**
 * The account allowed into the dashboard, or `null`. Stricter than `getAccount()`: it
 * checks how the person signed in, and asks the provider again when they came from it.
 * It says nothing of their rights on an organization.
 *
 * Kept out of `getAccount()` so that public pages never wait for the provider.
 */
export const getDashboardAccount = async (
  payload: Payload,
  headers: Headers,
): Promise<Account | null> => {
  const token = readSessionToken(headers)
  const session = token ? await findSession(payload, token) : null
  if (!session) return null

  const allowed =
    session.method === 'oidc'
      ? await isOidcSessionAlive(payload, session)
      : !getAuthConfig().dashboardRequiresOidc
  return allowed ? session.account : null
}
