import { getServerURL } from '@/lib/serverURL'

export type OidcConfig = {
  issuer: string
  clientId: string
  clientSecret: string
  requiredRole: string | null
  /** Whether the provider's organizations give rights here (`src/lib/memberships.ts`). */
  syncMemberships: boolean
  redirectUri: string
  postLogoutRedirectUri: string
}

export type AuthConfig = {
  /** `null` when the installation has no identity provider: magic links only. */
  oidc: OidcConfig | null
  /** Whether the dashboard refuses a session opened any other way. */
  dashboardRequiresOidc: boolean
}

const REQUIRED = ['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'] as const

const readBoolean = (name: string, value: string | undefined): boolean => {
  if (!value || value === 'false') return false
  if (value === 'true') return true
  throw new Error(`${name} must be true or false, got "${value}"`)
}

/** An empty value counts as unset: that is what a compose file passes. */
export const parseAuthConfig = (
  env: Record<string, string | undefined>,
  serverURL: string,
): AuthConfig => {
  const dashboardRequiresOidc = readBoolean('DASHBOARD_REQUIRE_OIDC', env.DASHBOARD_REQUIRE_OIDC)
  const syncMemberships = readBoolean('OIDC_SYNC_MEMBERSHIPS', env.OIDC_SYNC_MEMBERSHIPS)

  const missing = REQUIRED.filter((name) => !env[name])
  const wanted =
    dashboardRequiresOidc ||
    syncMemberships ||
    env.OIDC_REQUIRED_ROLE ||
    missing.length < REQUIRED.length
  if (!wanted) return { oidc: null, dashboardRequiresOidc }
  if (missing.length > 0) throw new Error(`Signing in with OIDC requires ${missing.join(', ')}.`)

  return {
    dashboardRequiresOidc,
    oidc: {
      issuer: env.OIDC_ISSUER!,
      clientId: env.OIDC_CLIENT_ID!,
      clientSecret: env.OIDC_CLIENT_SECRET!,
      requiredRole: env.OIDC_REQUIRED_ROLE || null,
      syncMemberships,
      redirectUri: `${serverURL}/api/accounts/oidc/callback`,
      postLogoutRedirectUri: `${serverURL}/`,
    },
  }
}

let cached: AuthConfig | undefined

/** The only reader of these variables. Checked at boot (`src/instrumentation.ts`). */
export const getAuthConfig = (): AuthConfig => {
  cached ??= parseAuthConfig(process.env, getServerURL())
  return cached
}

export const requireOidcConfig = (): OidcConfig => {
  const { oidc } = getAuthConfig()
  if (!oidc) throw new Error('OIDC is not configured')
  return oidc
}
