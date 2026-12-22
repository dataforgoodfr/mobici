import { describe, expect, it } from 'vitest'

import { parseAuthConfig } from '@/lib/auth/config'

const serverURL = 'https://mobici.example.org'
const parse = (env: Record<string, string | undefined>) => parseAuthConfig(env, serverURL)

const oidcEnv = {
  OIDC_ISSUER: 'https://auth.example.org/realms/democratie',
  OIDC_CLIENT_ID: 'mobici',
  OIDC_CLIENT_SECRET: 'secret',
}

describe('parseAuthConfig', () => {
  it('needs no provider: magic links only, dashboard included', () => {
    expect(parse({})).toEqual({ oidc: null, dashboardRequiresOidc: false })
  })

  it('counts empty values as unset, as a compose file passes them', () => {
    const empty = Object.fromEntries(Object.keys(oidcEnv).map((name) => [name, '']))
    expect(parse({ ...empty, OIDC_REQUIRED_ROLE: '', DASHBOARD_REQUIRE_OIDC: '' }).oidc).toBeNull()
  })

  it('derives the provider URLs from the server URL, and requires no role by default', () => {
    expect(parse(oidcEnv)).toEqual({
      dashboardRequiresOidc: false,
      oidc: {
        issuer: oidcEnv.OIDC_ISSUER,
        clientId: 'mobici',
        clientSecret: 'secret',
        requiredRole: null,
        syncMemberships: false,
        redirectUri: 'https://mobici.example.org/api/accounts/oidc/callback',
        postLogoutRedirectUri: 'https://mobici.example.org/',
      },
    })
  })

  it.each(['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'])(
    'refuses a provider configured without %s',
    (name) => {
      expect(() => parse({ ...oidcEnv, [name]: '' })).toThrow(name)
    },
  )

  it.each(['DASHBOARD_REQUIRE_OIDC', 'OIDC_REQUIRED_ROLE', 'OIDC_SYNC_MEMBERSHIPS'])(
    'refuses %s without a provider, rather than ignore it',
    (name) => {
      expect(() => parse({ [name]: 'true' })).toThrow(/OIDC_ISSUER/)
    },
  )

  it('trusts the provider with memberships only when told to', () => {
    expect(parse({ ...oidcEnv, OIDC_SYNC_MEMBERSHIPS: 'true' }).oidc?.syncMemberships).toBe(true)
  })

  it('reads DASHBOARD_REQUIRE_OIDC, and refuses anything but true or false', () => {
    expect(parse({ ...oidcEnv, DASHBOARD_REQUIRE_OIDC: 'true' }).dashboardRequiresOidc).toBe(true)
    expect(parse({ ...oidcEnv, DASHBOARD_REQUIRE_OIDC: 'false' }).dashboardRequiresOidc).toBe(false)
    expect(() => parse({ ...oidcEnv, DASHBOARD_REQUIRE_OIDC: 'yes' })).toThrow(
      /DASHBOARD_REQUIRE_OIDC.*yes/,
    )
  })
})
