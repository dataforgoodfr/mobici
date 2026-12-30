import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { consumeMagicLink, createMagicLink } from '@/lib/auth/magicLink'
import { readSessionToken } from '@/lib/auth/session'
import { hashToken } from '@/lib/auth/tokens'
import config from '@/payload.config'

import { adminCookie, rest } from '../helpers/rest'
import { signedInHeaders } from '../helpers/signedInHeaders'

let payload: Payload
let req: PayloadRequest
let orgId: number
let petitionId: number
let campaignId: number
let targetId: number
let channelId: string
let accountId: number

const run = Date.now()
const mine = { email: { contains: `actions-${run}` } }
const adminEmail = `actions-${run}-admin@example.com`
const password = `pw-${run}`
/** What the form sends when nobody is signed in. */
const visitor = { email: `actions-${run}-visitor@example.com`, pseudo: 'Visiteur', lang: 'fr' }

const signatures = async () =>
  (
    await payload.find({
      collection: 'petition-signatures',
      where: { petition: { equals: petitionId } },
      depth: 0,
    })
  ).docs
const submissions = async () =>
  (
    await payload.find({
      collection: 'interpellation-submissions',
      where: { campaign: { equals: campaignId } },
      depth: 0,
    })
  ).docs

/** Who the public write endpoints take the request to come from. */
describe('acting with an account session', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)

    orgId = (
      await payload.create({
        collection: 'organizations',
        data: { name: `Actions org ${run}`, slug: `actions-org-${run}` },
      })
    ).id
    const campaign = { organization: orgId, status: 'active' as const, title: 'Campagne' }
    petitionId = (
      await payload.create({
        collection: 'petitions',
        data: { ...campaign, slug: `actions-petition-${run}` },
      })
    ).id
    campaignId = (
      await payload.create({
        collection: 'interpellations',
        data: { ...campaign, slug: `actions-campaign-${run}` },
      })
    ).id
    const target = await payload.create({
      collection: 'campaign-targets',
      data: {
        campaign: campaignId,
        firstName: 'Alix',
        lastName: 'Dupont',
        role: 'Sénatrice',
        channels: [{ type: 'email', value: 'alix@example.com' }],
      },
    })
    targetId = target.id
    channelId = target.channels![0].id!
    accountId = (
      await payload.create({
        collection: 'accounts',
        data: { email: `actions-${run}-account@example.com`, pseudo: 'Sacha', emailVerified: true },
      })
    ).id
    await payload.create({ collection: 'admins', data: { email: adminEmail, password } })
  })

  const clearActions = async () => {
    await payload.delete({
      collection: 'petition-signatures',
      where: { petition: { equals: petitionId } },
    })
    await payload.delete({
      collection: 'interpellation-submissions',
      where: { campaign: { equals: campaignId } },
    })
  }
  beforeEach(clearActions)

  afterAll(async () => {
    await clearActions()
    await payload.delete({ collection: 'magic-links', where: mine })
    await payload.delete({ collection: 'accounts', where: mine })
    await payload.delete({ collection: 'admins', where: mine })
    await payload.delete({ collection: 'campaign-targets', id: targetId })
    await payload.delete({ collection: 'interpellations', id: campaignId })
    await payload.delete({ collection: 'petitions', id: petitionId })
    await payload.delete({ collection: 'organizations', id: orgId })
  })

  // A fresh address each time: one gets a single link per minute.
  let sent = 0
  const form = () => ({ ...visitor, email: `actions-${run}-visitor-${sent++}@example.com` })

  const sign = async (headers: Headers) =>
    (await rest('POST', `/petitions/${petitionId}/sign`, headers, form())).json()
  const interpellate = async (headers: Headers) =>
    (
      await rest('POST', `/campaign-targets/${targetId}/interpellate`, headers, {
        ...form(),
        channelId,
      })
    ).json()

  // The body names someone else each time: only the session may decide.
  it('writes straight away, in the name of the signed-in account', async () => {
    const headers = await signedInHeaders(req, accountId)

    expect(await sign(headers)).toEqual({ status: 'signed' })
    expect(await interpellate(headers)).toEqual({ status: 'submitted' })

    expect((await signatures()).map((row) => row.citizen)).toEqual([accountId])
    expect((await submissions()).map((row) => row.citizen)).toEqual([accountId])
  })

  it('sends a link and writes nothing with a forged or expired session', async () => {
    const expired = await signedInHeaders(req, accountId)
    await payload.update({
      collection: 'account-sessions',
      where: { tokenHash: { equals: hashToken(readSessionToken(expired)!) } },
      data: { expiresAt: new Date(Date.now() - 1000).toISOString() },
    })

    for (const headers of [new Headers({ Cookie: 'account-token=forged' }), expired]) {
      expect((await sign(headers)).status).toBe('link-sent')
      expect((await interpellate(headers)).status).toBe('link-sent')
    }
    expect(await signatures()).toHaveLength(0)
    expect(await submissions()).toHaveLength(0)
  })

  it('does not take an admin for an account', async () => {
    const headers = new Headers({ Cookie: await adminCookie(adminEmail, password) })

    expect((await sign(headers)).status).toBe('link-sent')
    expect((await interpellate(headers)).status).toBe('link-sent')
    expect(await signatures()).toHaveLength(0)
    expect(await submissions()).toHaveLength(0)
  })

  // An interpellation, because it is repeatable: nothing else would stop a double count.
  it('redeems a link once when it is confirmed several times at the same moment', async () => {
    const email = `actions-${run}-race@example.com`
    const { rawToken } = await createMagicLink(req, {
      email,
      pseudo: 'Camille',
      lang: 'fr',
      intent: {
        type: 'interpellation-submission',
        payload: { targetId, campaignId, channelId, channelType: 'email' },
      },
    })

    const results = await Promise.all(
      Array.from({ length: 5 }, async () =>
        consumeMagicLink(await createLocalReq({}, payload), rawToken),
      ),
    )

    const [winner, ...others] = results.filter(Boolean)
    expect(others).toHaveLength(0)
    expect(await submissions()).toHaveLength(1)
    const { totalDocs } = await payload.count({
      collection: 'account-sessions',
      where: { account: { equals: winner!.account.id } },
    })
    expect(totalDocs).toBe(1)
  })
})
