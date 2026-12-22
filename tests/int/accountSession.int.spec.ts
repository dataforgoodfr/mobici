import {
  createLocalReq,
  getPayload,
  handleEndpoints,
  type Payload,
  type PayloadRequest,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getAccount } from '@/lib/auth/account'
import { createAccountSession, readSessionToken } from '@/lib/auth/session'
import { createMagicLink } from '@/lib/auth/magicLink'
import { hashToken } from '@/lib/auth/tokens'
import config from '@/payload.config'

import { adminCookie, rest } from '../helpers/rest'
import { signedInHeaders } from '../helpers/signedInHeaders'

let payload: Payload
let req: PayloadRequest
let accountId: number

const run = Date.now()
const email = `session-${run}@example.com`
const adminEmail = `session-${run}-admin@example.com`
const password = `pw-${run}`

const sessions = async (account: number) =>
  (
    await payload.find({
      collection: 'account-sessions',
      where: { account: { equals: account } },
    })
  ).docs

/** Requests a link for this address and confirms it, as the confirm page's form does. */
const confirmLink = async (address: string, headers: Headers = new Headers()) => {
  const { rawToken } = await createMagicLink(req, { email: address, pseudo: 'Lin', lang: 'fr' })
  return handleEndpoints({
    config,
    request: new Request('http://localhost:3000/api/accounts/magic-link/verify', {
      method: 'POST',
      headers: new Headers([...headers, ['sec-fetch-site', 'same-origin']]),
      body: new URLSearchParams({ token: rawToken, lang: 'fr' }),
    }),
  })
}

describe('account sessions', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
    accountId = (
      await payload.create({
        collection: 'accounts',
        data: { email, pseudo: 'Sacha', emailVerified: true },
      })
    ).id
    await payload.create({ collection: 'admins', data: { email: adminEmail, password } })
  })

  afterAll(async () => {
    const mine = { email: { contains: `session-${run}` } }
    await payload.delete({ collection: 'accounts', where: mine })
    await payload.delete({ collection: 'admins', where: mine })
    await payload.delete({ collection: 'magic-links', where: mine })
  })

  it('resolves the account behind the cookie, and nobody without a valid one', async () => {
    const headers = await signedInHeaders(req, accountId)
    expect((await getAccount(payload, headers))?.id).toBe(accountId)

    expect(await getAccount(payload, new Headers())).toBeNull()
    expect(await getAccount(payload, new Headers({ Cookie: 'account-token=forged' }))).toBeNull()
  })

  it('confirming a link sets a cookie scripts cannot read, and records the method', async () => {
    const linkEmail = `session-${run}-link@example.com`
    const response = await confirmLink(linkEmail)

    const cookie = response.headers.get('set-cookie')!
    expect(cookie).toMatch(/; HttpOnly/i)
    expect(cookie).toMatch(/; SameSite=Lax/i)
    const account = await getAccount(payload, new Headers({ Cookie: cookie.split(';')[0] }))
    expect(account?.email).toBe(linkEmail)
    expect((await sessions(account!.id)).map((row) => row.method)).toEqual(['magic-link'])
  })

  it('stores only a hash of the token', async () => {
    const token = await createAccountSession(req, accountId, 'magic-link')
    const rows = await sessions(accountId)

    expect(rows.some((row) => row.tokenHash === hashToken(token))).toBe(true)
    expect(JSON.stringify(rows)).not.toContain(token)
    // The hash itself, read from a leaked table, must not open the session.
    const headers = new Headers({ Cookie: `account-token=${hashToken(token)}` })
    expect(await getAccount(payload, headers)).toBeNull()
  })

  it('refuses an expired session, and removes it at the next sign-in', async () => {
    const headers = await signedInHeaders(req, accountId)
    const tokenHash = hashToken(readSessionToken(headers)!)
    await payload.update({
      collection: 'account-sessions',
      where: { tokenHash: { equals: tokenHash } },
      data: { expiresAt: new Date(Date.now() - 1000).toISOString() },
    })
    expect(await getAccount(payload, headers)).toBeNull()

    await createAccountSession(req, accountId, 'magic-link')
    expect((await sessions(accountId)).some((row) => row.tokenHash === tokenHash)).toBe(false)
  })

  it('logging out revokes this session only, on the server too', async () => {
    const here = await signedInHeaders(req, accountId)
    const elsewhere = await signedInHeaders(req, accountId)

    const response = await rest('POST', '/accounts/session/logout', here)

    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toMatch(/^account-token=;/)
    expect(await getAccount(payload, here)).toBeNull()
    expect((await getAccount(payload, elsewhere))?.id).toBe(accountId)
  })

  // What a form on another site sends: the browser leaves our `SameSite` cookie out.
  it('leaves the cookie alone when the logout request does not carry it', async () => {
    const response = await rest('POST', '/accounts/session/logout')

    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('does not claim to have logged out when the session could not be deleted', async () => {
    const headers = await signedInHeaders(req, accountId)
    const failure = vi.spyOn(payload.db, 'deleteOne').mockRejectedValue(new Error('db down'))
    const response = await rest('POST', '/accounts/session/logout', headers)
    failure.mockRestore()

    expect(response.status).toBe(500)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect((await getAccount(payload, headers))?.id).toBe(accountId)
  })

  it('signing in again revokes the session it replaces in this browser, and no other', async () => {
    const here = await signedInHeaders(req, accountId)
    const elsewhere = await signedInHeaders(req, accountId)

    const response = await confirmLink(`session-${run}-next@example.com`, here)

    expect(response.headers.get('set-cookie')).toContain('account-token=')
    expect(await getAccount(payload, here)).toBeNull()
    expect((await getAccount(payload, elsewhere))?.id).toBe(accountId)
  })

  it('changing an email makes it unverified and signs the account out everywhere', async () => {
    const { id } = await payload.create({
      collection: 'accounts',
      data: { email: `session-${run}-old@example.com`, pseudo: 'Old', emailVerified: true },
    })
    const headers = await signedInHeaders(req, id)

    // Any other edit leaves both alone.
    await payload.update({ collection: 'accounts', id, data: { pseudo: 'New' } })
    expect((await getAccount(payload, headers))?.emailVerified).toBe(true)

    // As the admin panel does it, which may not touch `emailVerified` itself.
    const admin = new Headers({ Cookie: await adminCookie(adminEmail, password) })
    const patch = await rest('PATCH', `/accounts/${id}`, admin, {
      email: `session-${run}-new@example.com`,
      emailVerified: true,
    })

    expect(patch.status).toBe(200)
    expect((await payload.findByID({ collection: 'accounts', id })).emailVerified).toBe(false)
    expect(await getAccount(payload, headers)).toBeNull()
  })

  it('deleting an account deletes its sessions', async () => {
    const { id } = await payload.create({
      collection: 'accounts',
      data: { email: `session-${run}-gone@example.com`, pseudo: 'Gone' },
    })
    const headers = await signedInHeaders(req, id)

    await payload.delete({ collection: 'accounts', id })

    expect(await getAccount(payload, headers)).toBeNull()
    expect(await sessions(id)).toHaveLength(0)
  })

  it('stores emails trimmed and in lower case, so one address is one account', async () => {
    const mixed = ` Session-${run}-Case@Example.com `
    const account = await payload.create({
      collection: 'accounts',
      data: { email: mixed, pseudo: 'Case' },
    })
    expect(account.email).toBe(mixed.trim().toLowerCase())
    await expect(
      payload.create({ collection: 'accounts', data: { email: account.email, pseudo: 'Twin' } }),
    ).rejects.toThrow()
  })

  describe('towards Payload', () => {
    it('gets no token from a refresh route', async () => {
      const headers = await signedInHeaders(req, accountId)
      const response = await rest('POST', '/accounts/refresh-token', headers)

      expect(response.status).toBe(404)
      expect(response.headers.get('set-cookie')).toBeNull()
    })

    it('is refused by the admins refresh route, without a crash', async () => {
      const headers = await signedInHeaders(req, accountId)
      const response = await rest('POST', '/admins/refresh-token', headers)

      expect(response.status).toBe(403)
      expect(response.headers.get('set-cookie')).toBeNull()
    })

    it('cannot read or edit an account through REST, not even its own', async () => {
      const headers = await signedInHeaders(req, accountId)

      expect((await rest('GET', `/accounts/${accountId}`, headers)).status).toBe(403)
      const patch = await rest('PATCH', `/accounts/${accountId}`, headers, {
        email: `session-${run}-stolen@example.com`,
      })
      expect(patch.status).toBe(403)
      expect((await payload.findByID({ collection: 'accounts', id: accountId })).email).toBe(email)
    })

    it('keeps sessions out of the API, even for an admin', async () => {
      await createAccountSession(req, accountId, 'magic-link')
      const headers = new Headers({ Cookie: await adminCookie(adminEmail, password) })

      // The same admin can read accounts, so a 403 below is about the collection.
      expect((await rest('GET', '/accounts', headers)).status).toBe(200)
      expect((await rest('GET', '/account-sessions', headers)).status).toBe(403)
    })

    it('coexists with an admin session in the same browser', async () => {
      const accountCookie = (await signedInHeaders(req, accountId)).get('Cookie')!
      const headers = new Headers({
        Cookie: `${accountCookie}; ${await adminCookie(adminEmail, password)}`,
      })

      const { user } = await payload.auth({ headers })
      expect(user?.collection).toBe('admins')
      expect(user?.email).toBe(adminEmail)
      expect((await getAccount(payload, headers))?.id).toBe(accountId)
    })
  })
})
