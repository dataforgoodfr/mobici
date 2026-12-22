import type { Payload } from 'payload'

import { isOidcSessionAlive } from '@/lib/auth/oidcSession'
import { findSession, readSessionToken } from '@/lib/auth/session'
import { listManagedOrganizations, type ManagedOrganization } from '@/lib/memberships'
import type { Account } from '@/payload-types'

/**
 * Who is in the dashboard and what they may act for, or `null` if they must sign in.
 * Stricter than `getAccount()`: it asks the provider again when they came from it.
 * `organizations` is empty for a mere citizen.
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

  if (session.method === 'oidc' && !(await isOidcSessionAlive(payload, session))) return null

  return {
    account: session.account,
    organizations: await listManagedOrganizations(payload, session.account.id),
  }
}
