import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { confirmMagicLink } from '@/endpoints/magicLink'
import { citizenSessionStrategy } from '@/lib/citizenSession'
import {
  consumeMagicLink,
  createMagicLink,
  deadLinkRedirect,
  maskEmail,
  peekMagicLink,
} from '@/lib/magicLink'
import config from '@/payload.config'

let payload: Payload
let req: PayloadRequest

/** Unique per run so repeated runs never collide on emails. */
const run = Date.now()

const citizenIds: number[] = []

/** Pulls the `name=value` pair out of a `Set-Cookie` string, for building a `Cookie` header. */
const cookiePair = (setCookie: string): string => setCookie.split(';')[0]

describe('magic link', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
  })

  afterAll(async () => {
    if (citizenIds.length > 0) {
      await payload.delete({ collection: 'citizens', where: { id: { in: citizenIds } } })
    }
    await payload.delete({
      collection: 'magic-links',
      where: { email: { contains: `citizen-auth-${run}` } },
    })
  })

  it('round-trips: create → consume creates a verified citizen and a session cookie', async () => {
    const email = `citizen-auth-${run}-a@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })

    const result = await consumeMagicLink(req, rawToken)
    expect(result).not.toBeNull()
    expect(result!.citizen.email).toBe(email)
    expect(result!.citizen.pseudo).toBe('Sacha')
    expect(result!.citizen.emailVerified).toBe(true)
    expect(result!.cookie).toContain('citizen-token=')
    // `lang` round-trips through `magic-links.intent.payload`, not the verify
    // URL's query string — see the comment on `createMagicLink`.
    expect(result!.lang).toBe('fr')

    citizenIds.push(result!.citizen.id)
  })

  it('is single-use: consuming the same raw token twice returns null the second time', async () => {
    const email = `citizen-auth-${run}-b@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })

    const first = await consumeMagicLink(req, rawToken)
    expect(first).not.toBeNull()
    citizenIds.push(first!.citizen.id)

    const second = await consumeMagicLink(req, rawToken)
    expect(second).toBeNull()
  })

  it('rejects an expired token', async () => {
    const email = `citizen-auth-${run}-c@example.com`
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

  it('reuses the existing citizen on a second sign-in and does not overwrite an existing pseudo', async () => {
    const email = `citizen-auth-${run}-d@example.com`

    const { rawToken: firstToken } = await createMagicLink(req, {
      email,
      pseudo: 'Original',
      lang: 'fr',
    })
    const first = await consumeMagicLink(req, firstToken)
    citizenIds.push(first!.citizen.id)

    const { rawToken: secondToken } = await createMagicLink(req, {
      email,
      pseudo: 'Different',
      lang: 'fr',
    })
    const second = await consumeMagicLink(req, secondToken)

    expect(second!.citizen.id).toBe(first!.citizen.id)
    expect(second!.citizen.pseudo).toBe('Original')
  })

  it('citizenSessionStrategy authenticates a valid session cookie, and rejects a revoked one', async () => {
    const email = `citizen-auth-${run}-e@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })
    const { citizen, cookie } = (await consumeMagicLink(req, rawToken))!
    citizenIds.push(citizen.id)

    const headers = new Headers({ Cookie: cookiePair(cookie) })

    const authed = await citizenSessionStrategy.authenticate({ headers, payload })
    expect(authed.user?.collection).toBe('citizens')
    expect(authed.user?.id).toBe(citizen.id)

    // Revoke: clear the session array server-side, as logout does.
    await payload.update({ collection: 'citizens', id: citizen.id, data: { sessions: [] } })

    const afterRevoke = await citizenSessionStrategy.authenticate({ headers, payload })
    expect(afterRevoke.user).toBeNull()
  })

  it('an admin session wins over a citizen session in the same browser', async () => {
    const email = `citizen-auth-${run}-both@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })
    const { citizen, cookie } = (await consumeMagicLink(req, rawToken))!
    citizenIds.push(citizen.id)

    const adminEmail = `citizen-auth-${run}-admin@example.com`
    const admin = await payload.create({
      collection: 'admins',
      data: { email: adminEmail, password: 'test' },
    })
    try {
      const { token } = await payload.login({
        collection: 'admins',
        data: { email: adminEmail, password: 'test' },
      })
      const auth = (adminToken: string) =>
        payload.auth({
          headers: new Headers({ Cookie: `${cookiePair(cookie)}; payload-token=${adminToken}` }),
        })

      const both = await auth(token!)
      expect(both.user?.collection).toBe('admins')
      expect(both.user?.id).toBe(admin.id)

      // A stale admin cookie must not hide a valid citizen session.
      const stale = await auth('not-a-jwt')
      expect(stale.user?.collection).toBe('citizens')
      expect(stale.user?.id).toBe(citizen.id)
    } finally {
      await payload.delete({ collection: 'admins', id: admin.id })
    }
  })

  it('citizenSessionStrategy returns no user when no cookie is present', async () => {
    const authed = await citizenSessionStrategy.authenticate({ headers: new Headers(), payload })
    expect(authed.user).toBeNull()
  })

  it('opening a valid link writes nothing; the POST redeems it once', async () => {
    const email = `citizen-auth-${run}-scan@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })
    const citizens = () =>
      payload.find({ collection: 'citizens', where: { email: { equals: email } }, limit: 1 })

    // A mail scanner's visit.
    expect(await peekMagicLink(req, rawToken)).toEqual({
      title: 'Confirme ta connexion à mobibi',
      maskedEmail: 'c•••@example.com',
    })
    const { docs } = await payload.find({
      collection: 'magic-links',
      where: { email: { equals: email } },
    })
    expect(docs[0].usedAt).toBeFalsy()
    expect((await citizens()).docs).toHaveLength(0)

    const post = (origin: string | null = 'http://localhost:3000') =>
      confirmMagicLink.handler({
        ...req,
        headers: new Headers(origin ? { origin } : {}),
        formData: async () => new URLSearchParams({ token: rawToken, lang: 'fr' }),
      } as unknown as PayloadRequest)
    // A cross-site form post is refused and leaves the link unused.
    expect((await post('https://evil.example')).status).toBe(403)
    expect((await post(null)).status).toBe(403)
    expect((await citizens()).docs).toHaveLength(0)

    const ok = await post()
    expect(ok.status).toBe(303)
    expect(ok.headers.get('set-cookie')).toContain('citizen-token=')
    const created = (await citizens()).docs
    expect(created).toHaveLength(1)
    citizenIds.push(created[0].id)

    // Single-use, and a used link is not reported as expired: that message says to start again.
    const again = await post()
    expect(again.headers.get('location')).toContain('/fr?magicLink=used')
    expect(again.headers.get('set-cookie')).toBeNull()
    expect(await peekMagicLink(req, rawToken)).toBeNull()
  })

  it('the confirm page is titled after the pending action', async () => {
    const title = async (type: 'login' | 'petition-signature') => {
      const email = `citizen-auth-${run}-title-${type}@example.com`
      const intent = { type, payload: {} }
      const { rawToken } = await createMagicLink(req, {
        email,
        pseudo: 'Sacha',
        lang: 'fr',
        intent,
      })
      return (await peekMagicLink(req, rawToken))?.title
    }

    expect(await title('login')).toBe('Confirme ta connexion à mobibi')
    expect(await title('petition-signature')).toBe('Confirme ta signature')
  })

  it('masks everything but the first letter and the domain', () => {
    expect(maskEmail('jeanne.martin@exemple.org')).toBe('j•••@exemple.org')
    expect(maskEmail('j@exemple.org')).toBe('j•••@exemple.org')
  })

  it('a link redeemed under an admin session still records, and says the citizen is hidden', async () => {
    const email = `citizen-auth-${run}-under-admin@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })
    const res = await confirmMagicLink.handler({
      ...req,
      user: { id: 1, collection: 'admins' },
      headers: new Headers({ origin: 'http://localhost:3000' }),
      formData: async () => new URLSearchParams({ token: rawToken, lang: 'fr' }),
    } as unknown as PayloadRequest)

    expect(res.headers.get('location')).toMatch(/\/fr\?magicLink=admin$/)
    const { docs } = await payload.find({
      collection: 'citizens',
      where: { email: { equals: email } },
    })
    expect(docs).toHaveLength(1)
    citizenIds.push(docs[0].id)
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
