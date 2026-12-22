import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { AuthConfig } from '@/lib/auth/config'
import { dashboardSignInPath, getDashboardAccess } from '@/lib/auth/dashboard'
import { consumeMagicLink } from '@/lib/auth/magicLink'
import { accountSessionCookie, createAccountSession } from '@/lib/auth/session'
import { getAccount } from '@/lib/auth/account'
import config from '@/payload.config'

import { rest } from '../helpers/rest'
import { signedInHeaders } from '../helpers/signedInHeaders'

// Its own file: the configuration is read once per process.
const auth = vi.hoisted((): AuthConfig => ({ oidc: null, dashboardRequiresOidc: false }))
vi.mock('@/lib/auth/config', async (original) => ({
  ...(await original<typeof import('@/lib/auth/config')>()),
  getAuthConfig: () => auth,
}))

const getDashboardAccount = async (...args: Parameters<typeof getDashboardAccess>) =>
  (await getDashboardAccess(...args))?.account ?? null

let payload: Payload
let accountId: number
const run = Date.now()

describe('an installation without an identity provider', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const data = { email: `no-oidc-${run}@example.com`, pseudo: 'Lin', emailVerified: true }
    accountId = (await payload.create({ collection: 'accounts', data })).id
  })

  afterAll(async () => {
    const mine = { email: { contains: `no-oidc-${run}` } }
    await payload.delete({ collection: 'accounts', where: mine })
    await payload.delete({ collection: 'magic-links', where: mine })
  })

  it.each([
    ['GET', '/accounts/oidc/authorize'],
    ['GET', '/accounts/oidc/callback'],
    ['POST', '/accounts/oidc/backchannel-logout'],
  ])('%s %s answers 404', async (method, path) => {
    const response = await rest(method, path)
    expect(response.status).toBe(404)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('opens the dashboard with a magic link', async () => {
    const headers = await signedInHeaders(await createLocalReq({}, payload), accountId)
    expect((await getDashboardAccount(payload, headers))?.id).toBe(accountId)
    expect(await getDashboardAccount(payload, new Headers())).toBeNull()
  })

  it('no longer opens it with a session from a provider that was removed', async () => {
    const req = await createLocalReq({}, payload)
    const token = await createAccountSession(req, accountId, 'oidc')
    const headers = new Headers({ Cookie: accountSessionCookie(token).split(';')[0] })
    expect(await getDashboardAccount(payload, headers)).toBeNull()
  })

  it('refuses a magic-link session where the provider is required, on the dashboard only', async () => {
    const headers = await signedInHeaders(await createLocalReq({}, payload), accountId)
    auth.dashboardRequiresOidc = true
    try {
      expect(await getDashboardAccount(payload, headers)).toBeNull()
      expect((await getAccount(payload, headers))?.id).toBe(accountId)
    } finally {
      auth.dashboardRequiresOidc = false
    }
  })

  it('goes straight to a required provider only when nobody is signed in', async () => {
    const headers = await signedInHeaders(await createLocalReq({}, payload), accountId)
    const signInPage = '/fr/connexion?next=dashboard'
    expect(await dashboardSignInPath(payload, new Headers(), 'fr')).toBe(signInPage)
    auth.dashboardRequiresOidc = true
    try {
      expect(await dashboardSignInPath(payload, new Headers(), 'fr')).toBe(
        '/api/accounts/oidc/authorize?returnTo=%2Ffr%2Fdashboard',
      )
      expect(await dashboardSignInPath(payload, headers, 'fr')).toBe(signInPage)
    } finally {
      auth.dashboardRequiresOidc = false
    }
  })

  it.each([
    [true, '/fr/dashboard'],
    [undefined, '/fr'],
    ['https://evil.com', '/fr'],
  ])('a link requested with dashboard=%s lands on %s', async (dashboard, landing) => {
    const email = `no-oidc-${run}-${landing.length}-${typeof dashboard}@example.com`
    const requested = await rest('POST', '/accounts/magic-link', new Headers(), {
      email,
      pseudo: 'Lin',
      lang: 'fr',
      dashboard,
    })
    const { devToken } = await requested.json()
    const result = await consumeMagicLink(await createLocalReq({}, payload), devToken)
    expect(result?.redirectTo).toBe(landing)
  })
})
