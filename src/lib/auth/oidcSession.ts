import { sql } from 'drizzle-orm'
import * as oidcClient from 'openid-client'
import { NotFound, type Payload } from 'payload'

import { getAuthConfig, requireOidcConfig } from '@/lib/auth/config'
import { getOidcClient, hasRequiredRole, organizationAliases } from '@/lib/auth/oidcClient'
import { decryptSecret, encryptSecret } from '@/lib/auth/secretBox'
import { deleteSessions, type OidcSessionData } from '@/lib/auth/session'
import { getDrizzleDb } from '@/lib/db'
import { syncOidcMemberships } from '@/lib/memberships'
import type { AccountSession } from '@/payload-types'

/** Much shorter than a magic-link session: the provider decides who may come back. */
export const OIDC_SESSION_TTL_SECONDS = 12 * 60 * 60

type TokenResponse = oidcClient.TokenEndpointResponse & { expiresIn(): number | undefined }

/** The part of a token response a session keeps, ready to be stored. */
export const oidcSessionData = async (
  tokens: TokenResponse,
  secret: string,
): Promise<Omit<OidcSessionData, 'oidcSid'>> => {
  const expiresIn = tokens.expiresIn()
  return {
    accessTokenExpiresAt:
      expiresIn !== undefined ? new Date(Date.now() + expiresIn * 1000).toISOString() : null,
    // A refresh may return neither: the ones already stored stay valid.
    ...(tokens.refresh_token
      ? { refreshToken: await encryptSecret(tokens.refresh_token, secret) }
      : {}),
    ...(tokens.id_token ? { idToken: tokens.id_token } : {}),
  }
}

/**
 * The refresh token, for a single caller: with a provider that rotates them, a second
 * refresh would fail and wrongly end the session. The 30 seconds outlast the provider
 * call's 10-second timeout, so nobody claims the same token while the first one waits.
 */
const claimRefresh = async (payload: Payload, id: number): Promise<string | null> => {
  const result = await getDrizzleDb(payload).execute(
    sql`UPDATE account_sessions
        SET access_token_expires_at = now() + interval '30 seconds'
        WHERE id = ${id} AND refresh_token IS NOT NULL
          AND (access_token_expires_at IS NULL OR access_token_expires_at < now())
        RETURNING refresh_token`,
  )
  const rows = (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows) as
    { refresh_token: string }[] | undefined
  return rows?.[0]?.refresh_token ?? null
}

const refresh = async (
  payload: Payload,
  session: AccountSession,
  sealedRefreshToken: string,
): Promise<boolean> => {
  const tokens = await oidcClient.refreshTokenGrant(
    await getOidcClient(),
    await decryptSecret(sealedRefreshToken, payload.secret),
  )

  const oidc = requireOidcConfig()
  if (!hasRequiredRole(tokens.access_token, oidc)) {
    payload.logger.warn(`OIDC session ${session.id} revoked: required role missing`)
    await deleteSessions(payload, { id: { equals: session.id } })
    return false
  }

  await payload.update({
    collection: 'account-sessions',
    id: session.id,
    data: await oidcSessionData(tokens, payload.secret),
  })
  if (oidc.syncMemberships) {
    const accountId = typeof session.account === 'object' ? session.account.id : session.account
    await syncOidcMemberships(payload, accountId, organizationAliases(tokens.access_token))
  }
  return true
}

/**
 * Whether the provider still vouches for this session, asked again each time the access
 * token expires. If not, the session is deleted: this is what catches a disabled user or
 * a removed role, which back-channel logout may not report.
 *
 * A session without a refresh token cannot be asked about, and lasts until it expires.
 */
export const isOidcSessionAlive = async (
  payload: Payload,
  session: AccountSession,
): Promise<boolean> => {
  // The provider was removed from the configuration since.
  if (!getAuthConfig().oidc) return false

  const { accessTokenExpiresAt } = session
  if (!session.refreshToken) return true
  if (accessTokenExpiresAt && new Date(accessTokenExpiresAt) > new Date()) return true

  // Null: another request holds the refresh, and settles it for the next one.
  const sealedRefreshToken = await claimRefresh(payload, session.id)
  if (!sealedRefreshToken) return true

  try {
    return await refresh(payload, session, sealedRefreshToken)
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown error'
    const message = `OIDC session ${session.id} refresh failed: ${detail}`
    const revoked = error instanceof oidcClient.ResponseBodyError && error.error === 'invalid_grant'
    // NotFound: a concurrent logout deleted the row before the write-back.
    if (revoked || error instanceof NotFound) payload.logger.warn(message)
    else payload.logger.error(message)
    await deleteSessions(payload, { id: { equals: session.id } })
    return false
  }
}

/** Where to send the browser to end the provider's session too, or `null` if it cannot be. */
export const providerLogoutURL = async (
  payload: Payload,
  session: AccountSession,
): Promise<string | null> => {
  const { oidc } = getAuthConfig()
  if (!oidc || !session.idToken) return null

  try {
    const client = await getOidcClient()
    if (!client.serverMetadata().end_session_endpoint) return null
    return oidcClient.buildEndSessionUrl(client, {
      id_token_hint: session.idToken,
      post_logout_redirect_uri: oidc.postLogoutRedirectUri,
    }).href
  } catch (error) {
    // Our own session is already gone: an unreachable provider must not block the logout.
    const detail = error instanceof Error ? error.message : 'unknown error'
    payload.logger.error(`Logout could not reach the OIDC provider: ${detail}`)
    return null
  }
}
