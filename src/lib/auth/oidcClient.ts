import { decodeJwt } from 'jose'
import * as client from 'openid-client'

import { requireOidcConfig, type OidcConfig } from '@/lib/auth/config'

const REQUEST_TIMEOUT_MS = 10_000

let configuration: Promise<client.Configuration> | null = null

const discover = async (): Promise<client.Configuration> => {
  const { issuer, clientId, clientSecret } = requireOidcConfig()
  const issuerUrl = new URL(issuer)
  return client.discovery(issuerUrl, clientId, clientSecret, undefined, {
    [client.customFetch]: (url, options) =>
      fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    execute: issuerUrl.protocol === 'http:' ? [client.allowInsecureRequests] : [],
  })
}

/** Discovered on first use, not at boot: an unreachable provider must not stop the app. */
export const getOidcClient = (): Promise<client.Configuration> => {
  if (!configuration) {
    const pending = discover()
    configuration = pending
    pending.catch(() => {
      if (configuration === pending) configuration = null
    })
  }
  return configuration
}

/** Read from `resource_access.<client>.roles`, Keycloak's layout. True when no role is required. */
export const hasRequiredRole = (
  accessToken: string,
  { clientId, requiredRole }: OidcConfig,
): boolean => {
  if (!requiredRole) return true
  try {
    const { resource_access } = decodeJwt(accessToken)
    const roles = (resource_access as Record<string, { roles?: unknown }> | undefined)?.[clientId]
      ?.roles
    return Array.isArray(roles) && roles.includes(requiredRole)
  } catch {
    return false
  }
}

/** The `organization` claim, Keycloak's: a list of aliases, or an object keyed by them. */
export const organizationAliases = (accessToken: string): string[] => {
  try {
    const { organization } = decodeJwt(accessToken)
    const aliases: unknown[] = Array.isArray(organization)
      ? organization
      : organization && typeof organization === 'object'
        ? Object.keys(organization)
        : []
    return aliases.filter((alias): alias is string => typeof alias === 'string' && alias !== '')
  } catch {
    return []
  }
}
