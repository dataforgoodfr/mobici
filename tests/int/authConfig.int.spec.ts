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
    expect(parse({})).toEqual({ oidc: null })
  })

  it('counts empty values as unset, as a compose file passes them', () => {
    const empty = Object.fromEntries(Object.keys(oidcEnv).map((name) => [name, '']))
    expect(parse({ ...empty, OIDC_REQUIRED_ROLE: '', OIDC_SYNC_MEMBERSHIPS: '' }).oidc).toBeNull()
  })

  it('ignores a secret alone, as compose.yaml passes it', () => {
    expect(
      parse({ OIDC_ISSUER: '', OIDC_CLIENT_ID: '', OIDC_CLIENT_SECRET: 'secret' }).oidc,
    ).toBeNull()
  })

  it('derives the provider URLs from the server URL, and requires no role by default', () => {
    expect(parse(oidcEnv)).toEqual({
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

  it.each(['OIDC_REQUIRED_ROLE', 'OIDC_SYNC_MEMBERSHIPS'])(
    'refuses %s without a provider, rather than ignore it',
    (name) => {
      expect(() => parse({ [name]: 'true' })).toThrow(/OIDC_ISSUER/)
    },
  )

  it('trusts the provider with memberships only when told to, by true and nothing else', () => {
    const sync = (value: string) =>
      parse({ ...oidcEnv, OIDC_SYNC_MEMBERSHIPS: value }).oidc?.syncMemberships
    expect(sync('true')).toBe(true)
    expect(sync('false')).toBe(false)
    expect(() => sync('yes')).toThrow(/OIDC_SYNC_MEMBERSHIPS.*yes/)
  })
})
