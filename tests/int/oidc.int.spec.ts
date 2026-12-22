import { sql } from 'drizzle-orm'
import { generateKeyPair, SignJWT } from 'jose'
import {
  createLocalReq,
  getPayload,
  handleEndpoints,
  type Payload,
  type PayloadRequest,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { findOrCreateOidcAccount, getAccount } from '@/lib/auth/account'
import { requireOidcConfig } from '@/lib/auth/config'
import { getDashboardAccess } from '@/lib/auth/dashboard'
import { backchannelLogout } from '@/lib/auth/oidcBackchannel'
import { getOidcClient, hasRequiredRole, organizationAliases } from '@/lib/auth/oidcClient'
import { completeLogin, safeReturnTo, startLogin } from '@/lib/auth/oidcLogin'
import { decryptSecret } from '@/lib/auth/secretBox'
import { hashToken } from '@/lib/auth/tokens'
import { getDrizzleDb } from '@/lib/db'
import { syncOidcMemberships } from '@/lib/memberships'
import config from '@/payload.config'

import { startOidcMock, type MockUser, type OidcMock } from '../helpers/oidcMock'
import { rest } from '../helpers/rest'
import { signedInHeaders } from '../helpers/signedInHeaders'

let payload: Payload
let req: PayloadRequest
let mock: OidcMock

const run = Date.now()
const email = (name: string) => `oidc-${run}-${name}@example.org`
const sub = (name: string) => `${name}-${run}`

const cookieValue = (setCookie: string): string => {
  const pair = setCookie.split(';')[0]
  return pair.slice(pair.indexOf('=') + 1)
}

const callbackFor = async (user: MockUser, returnTo: string | null = null) => {
  mock.setUser(user)
  const { redirectUrl, setCookie } = await startLogin(payload, returnTo)
  const callback = await mock.authorizeCode(redirectUrl)
  return { search: callback.search, flowCookie: cookieValue(setCookie) }
}

const login = async (user: MockUser, returnTo: string | null = null) => {
  const { search, flowCookie } = await callbackFor(user, returnTo)
  return completeLogin(req, search, flowCookie)
}

const getDashboardAccount = async (...args: Parameters<typeof getDashboardAccess>) =>
  (await getDashboardAccess(...args))?.account ?? null

const verified = (name: string, extra: Partial<MockUser> = {}): MockUser => ({
  sub: sub(name),
  email: email(name),
  email_verified: true,
  given_name: name,
  roles: ['access'],
  sid: `sid-${name}-${run}`,
  ...extra,
})

const findBySubject = async (subject: string) =>
  (
    await payload.find({
      collection: 'accounts',
      where: { oidcSubject: { equals: subject } },
      depth: 0,
    })
  ).docs

const sessionsOf = async (accountId: number) =>
  (
    await payload.find({
      collection: 'account-sessions',
      where: { account: { equals: accountId } },
      depth: 0,
    })
  ).docs

const findSession = (id: number) =>
  payload.findByID({ collection: 'account-sessions', id, depth: 0, disableErrors: true })

/** An account made by the public site, before its owner ever used the provider. */
const createAccount = (name: string, data: { emailVerified?: boolean } = {}) =>
  payload.create({
    collection: 'accounts',
    data: { email: email(name), pseudo: `Pseudo ${name}`, emailVerified: true, ...data },
  })

const signIn = async (name: string, extra: Partial<MockUser> = {}) => {
  const user = verified(name, extra)
  const result = await login(user)
  if (!result.ok) throw new Error(`login failed: ${result.error}`)
  const [account] = await findBySubject(user.sub)
  const session = (await sessionsOf(account.id)).find(
    (row) => row.tokenHash === hashToken(result.sessionToken),
  )!
  const headers = new Headers({ Cookie: `account-token=${result.sessionToken}` })
  return { user, account, session, headers }
}

describe('OIDC sign-in', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
    mock = await startOidcMock(4010)
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'accounts',
      where: { email: { contains: `oidc-${run}-` } },
    })
    await mock.stop()
  })

  describe('safeReturnTo', () => {
    it.each(['/fr/dashboard', '/fr/dashboard?x=1'])('keeps %s', (value) => {
      expect(safeReturnTo(value)).toBe(value)
    })

    it('percent-encodes characters a Location header cannot carry', () => {
      expect(safeReturnTo('/fr/€')).toBe('/fr/%E2%82%AC')
    })

    it.each([
      '//evil.com',
      '/\\evil.com',
      'https://evil.com',
      '%2F%2Fevil.com',
      'javascript:alert(1)',
      '/\t/evil.com',
      '/..//evil.com',
      '',
      null,
      undefined,
    ])('rejects %j', (value) => {
      expect(safeReturnTo(value)).toBe('/fr/dashboard')
    })
  })

  it('creates a verified account and an encrypted session on first sign-in', async () => {
    const user = verified('first', { given_name: 'Alice', name: 'Alice Martin' })
    const result = await login(user, '/fr/dashboard?x=1')
    expect(result).toMatchObject({ ok: true, returnTo: '/fr/dashboard?x=1' })

    const [account] = await findBySubject(user.sub)
    expect(account).toMatchObject({
      email: user.email,
      emailVerified: true,
      oidcIssuer: mock.issuer,
      oidcSubject: user.sub,
    })
    // The pseudo is public: never the full name.
    expect(account.pseudo).toBe('Alice')
    expect(JSON.stringify(account)).not.toContain('Martin')

    const [session] = await sessionsOf(account.id)
    expect(session).toMatchObject({ method: 'oidc', oidcSid: user.sid })
    expect(session.idToken).toBeTruthy()
    const refreshToken = decryptSecret(session.refreshToken!, payload.secret)
    expect(session.refreshToken).not.toBe(refreshToken)
    expect(refreshToken).toMatch(/^[0-9a-f-]{36}$/)
    expect(new Date(session.accessTokenExpiresAt!).getTime()).toBeGreaterThan(Date.now())
    const lifetime = new Date(session.expiresAt).getTime() - Date.now()
    expect(Math.abs(lifetime - 12 * 3600_000)).toBeLessThan(60_000)
  })

  it.each([
    ['name-only', { given_name: undefined, name: 'Awa Diop' }, 'Awa'],
    ['nameless', { given_name: undefined }, 'Anonyme'],
    ['long-name', { given_name: 'a'.repeat(80) }, 'a'.repeat(50)],
  ])('picks a pseudo for a %s person', async (name, claims, pseudo) => {
    expect((await signIn(name, claims)).account.pseudo).toBe(pseudo)
  })

  it('recognises the person by their identity, whatever their email becomes there', async () => {
    const { account } = await signIn('again')
    const bystander = await createAccount('again-new')

    const later = await signIn('again', { email: bystander.email, given_name: 'Renamed' })

    expect(later.account).toMatchObject({ id: account.id, email: account.email, pseudo: 'again' })
    const untouched = await payload.findByID({ collection: 'accounts', id: bystander.id })
    expect(untouched.oidcSubject ?? null).toBeNull()
  })

  describe('joining an account', () => {
    it.each([
      ['same case', (value: string) => value],
      ['another case', (value: string) => value.toUpperCase()],
    ])('joins the one with the same email (%s), keeping its pseudo', async (label, transform) => {
      const name = `join-${label.replace(' ', '-')}`
      const existing = await createAccount(name)
      const phone = await signedInHeaders(req, existing.id)

      const { account } = await signIn(name, { email: transform(email(name)) })

      expect(account).toMatchObject({ id: existing.id, pseudo: existing.pseudo })
      // Being signed in elsewhere by magic link is not affected.
      expect((await getAccount(payload, phone))?.id).toBe(existing.id)
    })

    it('verifies an email an admin had typed in', async () => {
      const existing = await createAccount('join-unverified', { emailVerified: false })
      const { account } = await signIn('join-unverified')
      expect(account).toMatchObject({ id: existing.id, emailVerified: true })
    })

    it('refuses an account linked to another identity', async () => {
      const { account } = await signIn('owner')
      const result = await login(verified('intruder', { email: email('owner') }))

      expect(result).toMatchObject({ ok: false, error: 'email-conflict' })
      expect(await findBySubject(sub('intruder'))).toHaveLength(0)
      expect(await sessionsOf(account.id)).toHaveLength(1)
    })

    it('gives an account two identities want at once to only one', async () => {
      const { email: address } = await createAccount('join-race')
      const join = async (name: string) =>
        findOrCreateOidcAccount(await createLocalReq({}, payload), {
          issuer: mock.issuer,
          subject: sub(name),
          email: address,
          pseudo: name,
        })
      const results = await Promise.all([join('join-race-a'), join('join-race-b')])
      expect(results.filter(Boolean)).toHaveLength(1)
    })
  })

  it('creates exactly one account when two first sign-ins race', async () => {
    const user = verified('race')
    const a = await callbackFor(user)
    const b = await callbackFor(user)

    const results = await Promise.all([
      completeLogin(await createLocalReq({}, payload), a.search, a.flowCookie),
      completeLogin(await createLocalReq({}, payload), b.search, b.flowCookie),
    ])

    expect(results.map((r) => r.ok)).toEqual([true, true])
    const accounts = await findBySubject(user.sub)
    expect(accounts).toHaveLength(1)
    expect(await sessionsOf(accounts[0].id)).toHaveLength(2)
  })

  // The race above rarely interleaves both creates; this replays the losing side
  // deterministically, by creating the winner just before our own create runs.
  describe('when another sign-in wins the race to create', () => {
    const loseRaceTo = async (user: MockUser, winner: { oidcSubject?: string }) => {
      const { search, flowCookie } = await callbackFor(user)
      const create = payload.create.bind(payload)
      const spy = vi.spyOn(payload, 'create').mockImplementationOnce((async (
        args: Parameters<Payload['create']>[0],
      ) => {
        const data = { email: user.email!, pseudo: 'Winner', emailVerified: true }
        await create({
          collection: 'accounts',
          data: { ...data, ...(winner.oidcSubject ? { oidcIssuer: mock.issuer, ...winner } : {}) },
        })
        return create(args)
      }) as Payload['create'])
      try {
        return await completeLogin(req, search, flowCookie)
      } finally {
        spy.mockRestore()
      }
    }

    it.each([
      ['holds this identity', 'lost-same', sub('lost-same')],
      ['is a magic link for the same email', 'lost-link', undefined],
    ])('uses the winner when it %s', async (_, name, oidcSubject) => {
      expect((await loseRaceTo(verified(name), { oidcSubject })).ok).toBe(true)
      const accounts = await findBySubject(sub(name))
      expect(accounts.map((account) => account.pseudo)).toEqual(['Winner'])
      expect(await sessionsOf(accounts[0].id)).toHaveLength(1)
    })

    it('refuses when the winner is another identity', async () => {
      const result = await loseRaceTo(verified('lost-other'), { oidcSubject: sub('someone-else') })
      expect(result).toMatchObject({ ok: false, error: 'email-conflict' })
      expect(await findBySubject(sub('lost-other'))).toHaveLength(0)
    })
  })

  describe('refusals', () => {
    const expectNoAccount = async (subject: string) => {
      expect(await findBySubject(subject)).toHaveLength(0)
    }

    it('rejects a tampered state', async () => {
      const { search, flowCookie } = await callbackFor(verified('state'))
      const params = new URLSearchParams(search)
      params.set('state', 'forged')
      const result = await completeLogin(req, `?${params}`, flowCookie)
      expect(result).toMatchObject({ ok: false, error: 'state', returnTo: '/fr/dashboard' })
      await expectNoAccount(sub('state'))
    })

    it('rejects a missing flow cookie', async () => {
      const { search } = await callbackFor(verified('nocookie'))
      const result = await completeLogin(req, search, undefined)
      expect(result).toMatchObject({ ok: false, error: 'state', returnTo: '/fr/dashboard' })
      await expectNoAccount(sub('nocookie'))
    })

    it('rejects an invalid flow cookie', async () => {
      const { search } = await callbackFor(verified('badcookie'))
      const result = await completeLogin(req, search, 'not-a-jwt')
      expect(result).toMatchObject({ ok: false, error: 'state' })
      await expectNoAccount(sub('badcookie'))
    })

    it('rejects a replayed callback without throwing', async () => {
      const { search, flowCookie } = await callbackFor(verified('replay'))
      const first = await completeLogin(req, search, flowCookie)
      expect(first.ok).toBe(true)
      const [account] = await findBySubject(sub('replay'))

      const second = await completeLogin(req, search, flowCookie)
      expect(second.ok).toBe(false)
      if (!second.ok) expect(['state', 'provider']).toContain(second.error)
      expect(await sessionsOf(account.id)).toHaveLength(1)
    })

    it.each([
      ['nonce', { nonce: 'x' }],
      ['issuer', { iss: 'http://other' }],
      ['audience', { aud: 'other' }],
    ])('rejects an id token with a wrong %s', async (label, patch) => {
      const name = `tamper-${label}`
      const { search, flowCookie } = await callbackFor(verified(name))
      mock.tamperIdToken(patch)
      const result = await completeLogin(req, search, flowCookie)
      expect(result).toMatchObject({ ok: false, error: 'provider' })
      await expectNoAccount(sub(name))
    })

    it('reports a malformed provider email as provider, not email-conflict', async () => {
      const result = await login(verified('malformed', { email: 'not-an-email' }))
      expect(result).toMatchObject({ ok: false, error: 'provider' })
      await expectNoAccount(sub('malformed'))
    })

    it('rejects a missing email', async () => {
      const result = await login(verified('noemail', { email: undefined }))
      expect(result).toMatchObject({ ok: false, error: 'email-missing' })
      await expectNoAccount(sub('noemail'))
    })

    it('rejects an unverified email', async () => {
      const result = await login(verified('unverified', { email_verified: false }))
      expect(result).toMatchObject({ ok: false, error: 'email-unverified' })
      await expectNoAccount(sub('unverified'))
    })

    it('rejects a missing required role', async () => {
      const result = await login(verified('norole', { roles: [] }))
      expect(result).toMatchObject({ ok: false, error: 'access-denied' })
      await expectNoAccount(sub('norole'))
    })

    it('maps a provider access_denied to access-denied, even without a flow cookie', async () => {
      await callbackFor(verified('denied'))
      const result = await completeLogin(req, '?error=access_denied&state=s', undefined)
      expect(result).toMatchObject({ ok: false, error: 'access-denied', returnTo: '/fr/dashboard' })
      await expectNoAccount(sub('denied'))
    })

    it('maps any other provider error to provider', async () => {
      const { flowCookie } = await callbackFor(verified('providererror'))
      const result = await completeLogin(req, '?error=server_error', flowCookie)
      expect(result).toMatchObject({ ok: false, error: 'provider' })
      await expectNoAccount(sub('providererror'))
    })
  })

  it('requires no role when none is configured', () => {
    const oidc = requireOidcConfig()
    expect(hasRequiredRole('not-a-jwt', oidc)).toBe(false)
    expect(hasRequiredRole('not-a-jwt', { ...oidc, requiredRole: null })).toBe(true)
  })

  describe('getDashboardAccess', () => {
    const expireAccessToken = (id: number, value: string | null = new Date(0).toISOString()) =>
      payload.update({
        collection: 'account-sessions',
        id,
        data: { accessTokenExpiresAt: value },
      })

    it('returns the account for a fresh session without asking the provider', async () => {
      const { account, headers } = await signIn('da-fresh')
      const before = mock.refreshCount()
      expect(await getDashboardAccount(payload, headers)).toMatchObject({ id: account.id })
      expect(mock.refreshCount()).toBe(before)
    })

    it('returns null without a cookie or with a forged one', async () => {
      expect(await getDashboardAccount(payload, new Headers())).toBeNull()
      const forged = new Headers({ Cookie: 'account-token=forged' })
      expect(await getDashboardAccount(payload, forged)).toBeNull()
    })

    it('accepts a magic-link session, and never refreshes it', async () => {
      const { account } = await signIn('da-link')
      const before = mock.refreshCount()
      const headers = await signedInHeaders(req, account.id)
      expect(await getDashboardAccount(payload, headers)).toMatchObject({ id: account.id })
      expect(mock.refreshCount()).toBe(before)
    })

    it.each([
      ['expired', new Date(0).toISOString()],
      ['unknown', null],
    ])('refreshes once when the access token expiry is %s', async (label, value) => {
      const { account, session, headers } = await signIn(`da-refresh-${label}`)
      await expireAccessToken(session.id, value)
      const before = mock.refreshCount()

      expect(await getDashboardAccount(payload, headers)).toMatchObject({ id: account.id })
      expect(await getDashboardAccount(payload, headers)).toMatchObject({ id: account.id })
      expect(mock.refreshCount()).toBe(before + 1)

      const row = (await findSession(session.id))!
      expect(new Date(row.accessTokenExpiresAt!).getTime()).toBeGreaterThan(Date.now() + 60_000)
      expect(decryptSecret(row.refreshToken!, payload.secret)).not.toBe(
        decryptSecret(session.refreshToken!, payload.secret),
      )
      expect(row.idToken).toBeTruthy()
      // A refresh does not extend the session.
      expect(row.expiresAt).toBe(session.expiresAt)
    })

    it('leaves the provider alone on public pages', async () => {
      const { account, session, headers } = await signIn('da-public')
      await expireAccessToken(session.id)
      const before = mock.refreshCount()
      expect(await getAccount(payload, headers)).toMatchObject({ id: account.id })
      expect(mock.refreshCount()).toBe(before)
    })

    it('ends the session everywhere when the refresh is refused', async () => {
      const { session, headers } = await signIn('da-fail')
      await expireAccessToken(session.id)
      mock.failNextRefresh()
      expect(await getDashboardAccount(payload, headers)).toBeNull()
      expect(await findSession(session.id)).toBeNull()
      expect(await getAccount(payload, headers)).toBeNull()
    })

    it('ends the session when the role is gone', async () => {
      const { user, session, headers } = await signIn('da-role')
      await expireAccessToken(session.id)
      mock.setUser({ ...user, roles: [] })
      expect(await getDashboardAccount(payload, headers)).toBeNull()
      expect(await findSession(session.id)).toBeNull()
    })

    it('lets only one of several parallel requests refresh', async () => {
      const { account, session, headers } = await signIn('da-parallel')
      await expireAccessToken(session.id)
      const before = mock.refreshCount()

      const results = await Promise.all(
        Array.from({ length: 5 }, () => getDashboardAccount(payload, headers)),
      )

      expect(results.map((r) => r?.id)).toEqual(Array(5).fill(account.id))
      expect(mock.refreshCount()).toBe(before + 1)
    })

    it('keeps a session whose provider gave no refresh token', async () => {
      const { account, session, headers } = await signIn('da-no-refresh')
      await getDrizzleDb(payload).execute(
        sql`UPDATE account_sessions SET refresh_token = NULL WHERE id = ${session.id}`,
      )
      await expireAccessToken(session.id)
      expect(await getDashboardAccount(payload, headers)).toMatchObject({ id: account.id })
    })
  })

  describe('organizationAliases', () => {
    const token = (claims: Record<string, unknown>) =>
      `${btoa('{"alg":"none"}')}.${btoa(JSON.stringify(claims))}.`

    it.each([
      [{ organization: ['a', 'b'] }, ['a', 'b']],
      [{ organization: { a: { id: '1' }, b: {} } }, ['a', 'b']],
      [{ organization: ['a', null, '', 3] }, ['a']],
      [{ organization: 'a' }, []],
      [{}, []],
    ])('reads %j', (claims, aliases) => {
      expect(organizationAliases(token(claims))).toEqual(aliases)
    })

    it('reads nothing from a malformed token', () => {
      expect(organizationAliases('x')).toEqual([])
    })
  })

  describe('memberships', () => {
    const slug = (name: string) => `oidc-${run}-${name}`
    const createOrganization = (name: string) =>
      payload.create({ collection: 'organizations', data: { name: slug(name), slug: slug(name) } })
    const slugsFor = async (headers: Headers) =>
      (await getDashboardAccess(payload, headers))?.organizations.map((o) => o.slug)
    const membershipsOf = async (account: number) =>
      (
        await payload.find({
          collection: 'memberships',
          where: { account: { equals: account } },
          depth: 0,
        })
      ).docs.map(({ organization, source }) => ({ organization, source }))

    let a: number
    let b: number
    beforeAll(async () => {
      a = (await createOrganization('a')).id
      b = (await createOrganization('b')).id
    })
    afterAll(() =>
      payload.delete({
        collection: 'organizations',
        where: { slug: { contains: `oidc-${run}-` } },
      }),
    )

    it('gives no organization to someone who only signed in', async () => {
      const { headers } = await signIn('ms-none')
      expect(await slugsFor(headers)).toEqual([])
    })

    it("follows the provider's list, ignoring organizations unknown here", async () => {
      const { account, headers } = await signIn('ms-sync', {
        organizations: [slug('a'), 'unknown-org'],
      })
      expect(await slugsFor(headers)).toEqual([slug('a')])

      await signIn('ms-sync', { organizations: [slug('b')] })
      expect(await membershipsOf(account.id)).toEqual([{ organization: b, source: 'oidc' }])
      expect(
        await payload.count({
          collection: 'organizations',
          where: { slug: { equals: 'unknown-org' } },
        }),
      ).toEqual({ totalDocs: 0 })
    })

    it('counts them only in a session from the provider', async () => {
      const { account, headers } = await signIn('ms-link', { organizations: [slug('a')] })
      expect(await slugsFor(headers)).toEqual([slug('a')])
      expect(await slugsFor(await signedInHeaders(req, account.id))).toEqual([])
    })

    it('never touches the one an admin gave, and lists an organization once', async () => {
      const { account, headers } = await signIn('ms-admin', { organizations: [slug('a')] })
      // No source given: what the admin panel sends by default.
      await payload.create({
        collection: 'memberships',
        data: { account: account.id, organization: a } as {
          account: number
          organization: number
          source: 'admin'
        },
      })
      expect(await slugsFor(headers)).toEqual([slug('a')])

      await signIn('ms-admin', { organizations: [] })
      expect(await membershipsOf(account.id)).toEqual([{ organization: a, source: 'admin' }])
      expect(await slugsFor(await signedInHeaders(req, account.id))).toEqual([slug('a')])
    })

    it('removes one lost at the provider at the next refresh', async () => {
      const { user, account, session, headers } = await signIn('ms-refresh', {
        organizations: [slug('a'), slug('b')],
      })
      mock.setUser({ ...user, organizations: [slug('b')] })
      await payload.update({
        collection: 'account-sessions',
        id: session.id,
        data: { accessTokenExpiresAt: null },
      })
      expect(await slugsFor(headers)).toEqual([slug('b')])
      expect(await membershipsOf(account.id)).toEqual([{ organization: b, source: 'oidc' }])
    })

    it('two sign-ins at once add it once', async () => {
      const { account } = await signIn('ms-race')
      await Promise.all(
        Array.from({ length: 4 }, () => syncOidcMemberships(payload, account.id, [slug('a')])),
      )
      expect(await membershipsOf(account.id)).toEqual([{ organization: a, source: 'oidc' }])
    })

    it('without the setting, asks for no organization and gives no right', async () => {
      const oidc = requireOidcConfig()
      const { headers } = await signIn('ms-off', { organizations: [slug('a')] })
      oidc.syncMemberships = false
      try {
        const { redirectUrl } = await startLogin(payload, null)
        expect(new URL(redirectUrl).searchParams.get('scope')).toBe('openid email profile')
        expect(await slugsFor(headers)).toEqual([])
        const other = await signIn('ms-off-other', { organizations: [slug('a')] })
        expect(await membershipsOf(other.account.id)).toEqual([])
      } finally {
        oidc.syncMemberships = true
      }
    })

    it('goes away with its account or its organization', async () => {
      const gone = await createOrganization('gone')
      const { account } = await signIn('ms-gone', { organizations: [slug('gone'), slug('a')] })
      await payload.delete({ collection: 'organizations', id: gone.id })
      expect(await membershipsOf(account.id)).toEqual([{ organization: a, source: 'oidc' }])
      await payload.delete({ collection: 'accounts', id: account.id })
      expect(await membershipsOf(account.id)).toEqual([])
    })
  })

  describe('backchannelLogout', () => {
    const BACKCHANNEL_EVENT = 'http://schemas.openid.net/event/backchannel-logout'

    const twoSessions = async (name: string) => {
      const first = await signIn(name, { sid: `sid-${name}-a-${run}` })
      const second = await signIn(name, { sid: `sid-${name}-b-${run}` })
      return { user: first.user, first: first.session, second: second.session }
    }

    const logoutToken = (claims: Record<string, unknown>) =>
      mock.buildLogoutToken({ aud: 'mobici', events: { [BACKCHANNEL_EVENT]: {} }, ...claims })

    it('deletes only the session with that sid', async () => {
      const { user, first, second } = await twoSessions('bc-sid')
      const token = await logoutToken({ sid: first.oidcSid, sub: user.sub })

      expect(await backchannelLogout(payload, token)).toBe(true)
      expect(await findSession(first.id)).toBeNull()
      expect(await findSession(second.id)).not.toBeNull()
    })

    it('does not delete a sid belonging to another subject', async () => {
      const { first } = await twoSessions('bc-sid-other')
      const token = await logoutToken({ sid: first.oidcSid, sub: sub('someone-else') })

      expect(await backchannelLogout(payload, token)).toBe(true)
      expect(await findSession(first.id)).not.toBeNull()
    })

    it('deletes every session of the subject without a sid', async () => {
      const { user, first, second } = await twoSessions('bc-sub')
      const other = await signIn('bc-sub-bystander')

      expect(await backchannelLogout(payload, await logoutToken({ sub: user.sub }))).toBe(true)
      expect(await findSession(first.id)).toBeNull()
      expect(await findSession(second.id)).toBeNull()
      expect(await findSession(other.session.id)).not.toBeNull()
    })

    it("leaves the same person's magic-link sessions open", async () => {
      const { user, account, session } = await signIn('bc-link')
      const phone = await signedInHeaders(req, account.id)

      expect(await backchannelLogout(payload, await logoutToken({ sub: user.sub }))).toBe(true)
      expect(await findSession(session.id)).toBeNull()
      expect((await getAccount(payload, phone))?.id).toBe(account.id)
    })

    it('accepts an unknown sid and deletes nothing', async () => {
      const { first, second } = await twoSessions('bc-unknown')
      expect(await backchannelLogout(payload, await logoutToken({ sid: 'unknown' }))).toBe(true)
      expect(await findSession(first.id)).not.toBeNull()
      expect(await findSession(second.id)).not.toBeNull()
    })

    const foreignKeyToken = async (claims: Record<string, unknown>) => {
      const { privateKey } = await generateKeyPair('RS256')
      return new SignJWT({
        iss: mock.issuer,
        aud: 'mobici',
        iat: Math.floor(Date.now() / 1000),
        jti: 'foreign',
        events: { [BACKCHANNEL_EVENT]: {} },
        ...claims,
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'foreign' })
        .sign(privateKey)
    }

    it.each([
      ['a wrong audience', (sid: string) => logoutToken({ sid, aud: 'other' })],
      ['a wrong issuer', (sid: string) => logoutToken({ sid, iss: 'http://other' })],
      ['no events', (sid: string) => mock.buildLogoutToken({ sid, aud: 'mobici' })],
      [
        'an events claim without the logout event',
        (sid: string) => logoutToken({ sid, events: { 'http://other/event': {} } }),
      ],
      [
        'a non-object logout event',
        (sid: string) => logoutToken({ sid, events: { [BACKCHANNEL_EVENT]: 'yes' } }),
      ],
      ['a nonce', (sid: string) => logoutToken({ sid, nonce: 'n' })],
      ['neither sid nor sub', () => logoutToken({})],
      ['no iat', (sid: string) => logoutToken({ sid, iat: undefined })],
      [
        'a stale iat',
        (sid: string) => logoutToken({ sid, iat: Math.floor(Date.now() / 1000) - 600 }),
      ],
      ['another signing key', (sid: string) => foreignKeyToken({ sid })],
      ['garbage', () => Promise.resolve('not-a-jwt')],
    ])('rejects a token with %s and deletes nothing', async (label, build) => {
      const { first } = await twoSessions(`bc-bad-${label.replace(/\W+/g, '-')}`)
      const token = await build(first.oidcSid!)
      const warn = vi.spyOn(payload.logger, 'warn')
      try {
        expect(await backchannelLogout(payload, token)).toBe(false)
        expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^Back-channel logout rejected: /))
        for (const [message] of warn.mock.calls) expect(String(message)).not.toContain(token)
      } finally {
        warn.mockRestore()
      }
      expect(await findSession(first.id)).not.toBeNull()
    })

    it('accepts a token issued slightly in the future', async () => {
      const { first } = await twoSessions('bc-skew')
      const token = await logoutToken({
        sid: first.oidcSid,
        iat: Math.floor(Date.now() / 1000) + 20,
      })
      expect(await backchannelLogout(payload, token)).toBe(true)
      expect(await findSession(first.id)).toBeNull()
    })

    it('rejects an HMAC token even when it is otherwise valid', async () => {
      const { first } = await twoSessions('bc-hmac')
      const token = await new SignJWT({
        iss: mock.issuer,
        aud: 'mobici',
        sid: first.oidcSid,
        events: { [BACKCHANNEL_EVENT]: {} },
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .sign(new TextEncoder().encode('test-secret'))
      expect(await backchannelLogout(payload, token)).toBe(false)
      expect(await findSession(first.id)).not.toBeNull()
    })
  })

  describe('endpoints', () => {
    const callback = (search: string, cookie: string) =>
      rest('GET', `/accounts/oidc/callback${search}`, new Headers({ Cookie: cookie }))

    it('authorize redirects to the provider with a ten-minute flow cookie', async () => {
      const response = await rest('GET', '/accounts/oidc/authorize?returnTo=%2Ffr%2Fdashboard')
      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.origin).toBe(mock.issuer)
      expect(location.searchParams.get('scope')).toBe('openid email profile organization:*')
      expect(location.searchParams.get('redirect_uri')).toBe(
        'http://localhost:3000/api/accounts/oidc/callback',
      )
      const cookie = response.headers.get('set-cookie')!
      expect(cookie).toMatch(/^oidc-flow=[^;]+;/)
      expect(cookie).toMatch(/; Max-Age=600/)
      expect(cookie).toMatch(/; HttpOnly/)
      expect(cookie).toMatch(/; SameSite=Lax/)
    })

    it('callback signs in and replaces the session of this browser', async () => {
      const citizen = await createAccount('ep-citizen')
      const before = await signedInHeaders(req, citizen.id)
      const { search, flowCookie } = await callbackFor(verified('ep-ok'), '/fr/€')

      const response = await callback(search, `oidc-flow=${flowCookie}; ${before.get('Cookie')}`)

      expect(response.status).toBe(302)
      expect(response.headers.get('location')).toBe('/fr/%E2%82%AC')
      const [cleared, session] = response.headers.getSetCookie()
      expect(cleared).toMatch(/^oidc-flow=;.*Expires=Thu, 01 Jan 1970/)
      expect(session).toMatch(/^account-token=[^;]+;.*Max-Age=43200/)
      expect(session).toMatch(/; HttpOnly/)
      const after = new Headers({ Cookie: session.split(';')[0] })
      expect((await getAccount(payload, after))?.email).toBe(email('ep-ok'))
      expect(await getAccount(payload, before)).toBeNull()
    })

    it('a refused callback shows the error code and leaves the current session alone', async () => {
      const citizen = await createAccount('ep-kept')
      const before = await signedInHeaders(req, citizen.id)
      const { search } = await callbackFor(verified('ep-error'))

      const response = await callback(search, before.get('Cookie')!)

      expect(response.status).toBe(302)
      expect(response.headers.get('location')).toBe('/fr/connexion?next=dashboard&error=state')
      expect(response.headers.getSetCookie()).toHaveLength(1)
      expect(await findBySubject(sub('ep-error'))).toHaveLength(0)
      expect((await getAccount(payload, before))?.id).toBe(citizen.id)
    })

    it('logout ends the session here, and says where to end it at the provider', async () => {
      const { session, headers } = await signIn('ep-logout')
      const response = await rest('POST', '/accounts/session/logout', headers)

      expect(response.status).toBe(200)
      expect(response.headers.get('set-cookie')).toMatch(/^account-token=;/)
      expect(await findSession(session.id)).toBeNull()
      const url = new URL((await response.json()).redirectTo)
      const endSession = (await getOidcClient()).serverMetadata().end_session_endpoint!
      expect(`${url.origin}${url.pathname}`).toBe(endSession)
      expect(url.searchParams.get('id_token_hint')).toBe(session.idToken)
      expect(url.searchParams.get('post_logout_redirect_uri')).toBe('http://localhost:3000/')
    })

    it('logout of a magic-link session stays on the site', async () => {
      const { account } = await signIn('ep-logout-link')
      const headers = await signedInHeaders(req, account.id)
      const response = await rest('POST', '/accounts/session/logout', headers)
      expect(await response.json()).toEqual({ redirectTo: null })
    })

    const backchannel = async (body: string) =>
      handleEndpoints({
        config,
        request: new Request('http://localhost:3000/api/accounts/oidc/backchannel-logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        }),
      })

    it('back-channel answers 200 for a valid token', async () => {
      const { user, session } = await signIn('ep-bc')
      const token = await mock.buildLogoutToken({
        sub: user.sub,
        aud: 'mobici',
        events: { 'http://schemas.openid.net/event/backchannel-logout': {} },
      })
      const response = await backchannel(new URLSearchParams({ logout_token: token }).toString())
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await findSession(session.id)).toBeNull()
    })

    it.each([
      ['an invalid token', 'logout_token=not-a-jwt'],
      ['a missing token', ''],
    ])('back-channel answers 400 for %s', async (_, body) => {
      const response = await backchannel(body)
      expect(response.status).toBe(400)
      expect(response.headers.get('cache-control')).toBe('no-store')
    })
  })
})
