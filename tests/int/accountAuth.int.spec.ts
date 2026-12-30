import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { confirmMagicLink, requestMagicLink } from '@/endpoints/auth/magicLink'
import {
  consumeMagicLink,
  createMagicLink,
  deadLinkRedirect,
  isRequestingBrowser,
  maskEmail,
  peekMagicLink,
} from '@/lib/auth/magicLink'
import config from '@/payload.config'

let payload: Payload
let req: PayloadRequest

/** Unique per run so repeated runs never collide on emails. */
const run = Date.now()

const accountIds: number[] = []

describe('magic link', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
  })

  afterAll(async () => {
    if (accountIds.length > 0) {
      await payload.delete({ collection: 'accounts', where: { id: { in: accountIds } } })
    }
    await payload.delete({
      collection: 'magic-links',
      where: { email: { contains: `account-auth-${run}` } },
    })
  })

  it('round-trips: create → consume creates a verified account and a session', async () => {
    const email = `account-auth-${run}-a@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })

    const result = await consumeMagicLink(req, rawToken)
    expect(result).not.toBeNull()
    expect(result!.account.email).toBe(email)
    expect(result!.account.pseudo).toBe('Sacha')
    expect(result!.account.emailVerified).toBe(true)
    expect(result!.sessionToken).toBeTruthy()
    // `lang` round-trips through `magic-links.intent.payload`, not the verify
    // URL's query string — see the comment on `createMagicLink`.
    expect(result!.lang).toBe('fr')

    accountIds.push(result!.account.id)
  })

  it('is single-use: consuming the same raw token twice returns null the second time', async () => {
    const email = `account-auth-${run}-b@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })

    const first = await consumeMagicLink(req, rawToken)
    expect(first).not.toBeNull()
    accountIds.push(first!.account.id)

    const second = await consumeMagicLink(req, rawToken)
    expect(second).toBeNull()
  })

  it('rejects an expired token', async () => {
    const email = `account-auth-${run}-c@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })

    const { docs } = await payload.find({
      collection: 'magic-links',
      where: { email: { equals: email } },
      limit: 1,
    })
    await payload.update({
      collection: 'magic-links',
      id: docs[0].id,
      data: { expiresAt: new Date(Date.now() - 1000).toISOString() },
    })

    const result = await consumeMagicLink(req, rawToken)
    expect(result).toBeNull()
    expect(await deadLinkRedirect(req, rawToken, 'fr')).toBe('/fr?magicLink=expired')
    expect(await deadLinkRedirect(req, 'unknown', 'fr')).toBe('/fr?magicLink=expired')
    expect(await deadLinkRedirect(req, undefined, 'fr')).toBe('/fr?magicLink=expired')
  })

  it('reuses the existing account on a second sign-in and does not overwrite an existing pseudo', async () => {
    const email = `account-auth-${run}-d@example.com`

    const { rawToken: firstToken } = await createMagicLink(req, {
      email,
      pseudo: 'Original',
      lang: 'fr',
    })
    const first = await consumeMagicLink(req, firstToken)
    accountIds.push(first!.account.id)

    const { rawToken: secondToken } = await createMagicLink(req, {
      email,
      pseudo: 'Different',
      lang: 'fr',
    })
    const second = await consumeMagicLink(req, secondToken)

    expect(second!.account.id).toBe(first!.account.id)
    expect(second!.account.pseudo).toBe('Original')
  })

  it('verifies an account an admin created beforehand, and keeps its pseudo', async () => {
    const email = `account-auth-${run}-imported@example.com`
    const imported = await payload.create({
      collection: 'accounts',
      data: { email, pseudo: 'Importée' },
    })
    accountIds.push(imported.id)
    expect(imported.emailVerified).toBe(false)

    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Autre', lang: 'fr' })
    const result = await consumeMagicLink(req, rawToken)

    expect(result!.account.id).toBe(imported.id)
    expect(result!.account.emailVerified).toBe(true)
    expect(result!.account.pseudo).toBe('Importée')
  })

  it('opening a valid link writes nothing; the POST redeems it once', async () => {
    const email = `account-auth-${run}-scan@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })
    const accounts = () =>
      payload.find({ collection: 'accounts', where: { email: { equals: email } }, limit: 1 })

    // A mail scanner's visit.
    expect(await peekMagicLink(req, rawToken)).toEqual({
      title: 'Confirme ta connexion à mobici',
      maskedEmail: 'a•••@example.com',
    })
    const { docs } = await payload.find({
      collection: 'magic-links',
      where: { email: { equals: email } },
    })
    expect(docs[0].usedAt).toBeFalsy()
    expect((await accounts()).docs).toHaveLength(0)

    const post = (origin: string | null = 'http://localhost:3000') =>
      confirmMagicLink.handler({
        ...req,
        headers: new Headers(origin ? { origin } : {}),
        formData: async () => new URLSearchParams({ token: rawToken, lang: 'fr' }),
      } as unknown as PayloadRequest)
    // A cross-site form post is refused and leaves the link unused.
    expect((await post('https://evil.example')).status).toBe(403)
    expect((await post(null)).status).toBe(403)
    expect((await accounts()).docs).toHaveLength(0)

    const ok = await post()
    expect(ok.status).toBe(303)
    expect(ok.headers.get('set-cookie')).toContain('account-token=')
    const created = (await accounts()).docs
    expect(created).toHaveLength(1)
    accountIds.push(created[0].id)

    // Single-use, and a used link is not reported as expired: that message says to start again.
    const again = await post()
    expect(again.headers.get('location')).toContain('/fr?magicLink=used')
    expect(again.headers.get('set-cookie')).toBeNull()
    expect(await peekMagicLink(req, rawToken)).toBeNull()
  })

  it('marks the browser that requested the link, for that link only', async () => {
    const request = async (site: string) => {
      const response = await requestMagicLink.handler({
        ...req,
        headers: new Headers({ 'sec-fetch-site': site }),
        json: async () => ({ email: `account-auth-${run}-${site}@example.com`, pseudo: 'Sacha' }),
      } as unknown as PayloadRequest)
      const cookie = response.headers.get('set-cookie')
      return { cookie, token: (await response.json()).devToken as string }
    }

    const { cookie, token } = await request('same-origin')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).not.toContain(token)
    const headers = new Headers({ cookie: cookie!.split(';')[0] })
    expect(isRequestingBrowser(headers, token)).toBe(true)
    expect(isRequestingBrowser(headers, 'another-token')).toBe(false)
    expect(isRequestingBrowser(new Headers(), token)).toBe(false)

    // Another site must not be able to mark a visitor's browser for the attacker's link.
    expect((await request('cross-site')).cookie).toBeNull()
  })

  it('the confirm page is titled after the pending action', async () => {
    const title = async (type: 'login' | 'petition-signature') => {
      const email = `account-auth-${run}-title-${type}@example.com`
      const intent = { type, payload: {} }
      const { rawToken } = await createMagicLink(req, {
        email,
        pseudo: 'Sacha',
        lang: 'fr',
        intent,
      })
      return (await peekMagicLink(req, rawToken))?.title
    }

    expect(await title('login')).toBe('Confirme ta connexion à mobici')
    expect(await title('petition-signature')).toBe('Confirme ta signature')
  })

  it('masks everything but the first letter and the domain', () => {
    expect(maskEmail('jeanne.martin@exemple.org')).toBe('j•••@exemple.org')
    expect(maskEmail('j@exemple.org')).toBe('j•••@exemple.org')
  })

  it('the confirm POST trusts Sec-Fetch-Site when the Origin does not match the server URL', async () => {
    // An unknown token: 303 means the request got past the check, 403 that it did not.
    const status = async (site: string, origin: string) => {
      const res = await confirmMagicLink.handler({
        ...req,
        headers: new Headers({ 'sec-fetch-site': site, origin }),
        formData: async () => new URLSearchParams({ token: 'unknown' }),
      } as unknown as PayloadRequest)
      return res.status
    }

    expect(await status('same-origin', 'https://www.other-address.example')).toBe(303)
    expect(await status('same-origin', 'null')).toBe(303)
    expect(await status('same-site', 'https://other.other-address.example')).toBe(403)
    expect(await status('cross-site', 'https://evil.example')).toBe(403)
  })
})
