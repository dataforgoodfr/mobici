import type { Payload } from 'payload'

import { getAccount } from '@/lib/auth/account'
import { getAuthConfig } from '@/lib/auth/config'
import { dashboardPath, loginPath, oidcLoginPath } from '@/lib/auth/loginPaths'
import { isOidcSessionAlive } from '@/lib/auth/oidcSession'
import { findSession, readSessionToken } from '@/lib/auth/session'
import { listManagedOrganizations, type ManagedOrganization } from '@/lib/memberships'
import type { Locale } from '@/lib/locale'
import type { Account } from '@/payload-types'

/**
 * Who is in the dashboard and what they may act for, or `null` if they must sign in.
 * Stricter than `getAccount()`: it checks how the person signed in, and asks the
 * provider again when they came from it. `organizations` is empty for a mere citizen.
 *
 * Kept out of `getAccount()` so that public pages never wait for the provider.
 */
export const getDashboardAccess = async (
  payload: Payload,
  headers: Headers,
): Promise<{ account: Account; organizations: ManagedOrganization[] } | null> => {
  const token = readSessionToken(headers)
  const session = token ? await findSession(payload, token) : null
  if (!session) return null

  const allowed =
    session.method === 'oidc'
      ? await isOidcSessionAlive(payload, session)
      : !getAuthConfig().dashboardRequiresOidc
  if (!allowed) return null

  return {
    account: session.account,
    organizations: await listManagedOrganizations(payload, session),
  }
}

/**
 * Where to send someone `getDashboardAccess()` refused. Straight to the provider when it
 * is the only way in, but never for someone signed in: it could answer at once with
 * another identity, and silently replace their session. They choose on the sign-in page.
 */
export const dashboardSignInPath = async (
  payload: Payload,
  headers: Headers,
  lang: Locale,
): Promise<string> => {
  const direct = getAuthConfig().dashboardRequiresOidc && !(await getAccount(payload, headers))
  return direct ? oidcLoginPath(dashboardPath(lang)) : loginPath(dashboardPath(lang))
}
