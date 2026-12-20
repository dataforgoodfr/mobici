import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { signPetition } from '@/endpoints/signPetition'
import { submitInterpellation } from '@/endpoints/submitInterpellation'
import config from '@/payload.config'
import { callEndpoint } from '../helpers/callEndpoint'

/** What the two public write endpoints refuse — and that a refusal writes nothing. */
describe('public write endpoints, rejections', () => {
  const run = Date.now()
  const email = `rejections-${run}@example.com`
  const unknownId = 2_000_000_000

  let payload: Payload
  let orgId: number
  const created: { collection: 'petitions' | 'interpellations'; id: number }[] = []
  let petition: { active: number; draft: number; closed: number }
  type Target = { id: number; channelId: string }
  let target: { active: Target; draft: Target; closed: Target }

  const makePetition = async (value: 'active' | 'draft' | 'archived') => {
    const doc = await payload.create({
      collection: 'petitions',
      data: {
        organization: orgId,
        slug: `rejections-petition-${value}-${run}`,
        status: value,
        title: 'Pétition',
        additionalFields: [{ label: 'Code postal' }],
      },
    })
    created.push({ collection: 'petitions', id: doc.id })
    return doc.id
  }

  const makeTarget = async (value: 'active' | 'draft' | 'archived') => {
    const campaign = await payload.create({
      collection: 'interpellations',
      data: {
        organization: orgId,
        slug: `rejections-campaign-${value}-${run}`,
        status: value,
        title: 'Campagne',
      },
    })
    created.push({ collection: 'interpellations', id: campaign.id })
    const doc = await payload.create({
      collection: 'campaign-targets',
      data: {
        campaign: campaign.id,
        firstName: 'Alix',
        lastName: 'Dupont',
        role: 'Sénatrice',
        channels: [
          { type: 'email', value: 'alix@example.com', feedbackFields: [{ label: 'Retour' }] },
        ],
      },
    })
    return { id: doc.id, channelId: doc.channels?.[0]?.id ?? '' }
  }

  const linksFor = async (address: string) =>
    (await payload.find({ collection: 'magic-links', where: { email: { equals: address } } })).docs

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    orgId = (
      await payload.create({
        collection: 'organizations',
        data: { name: `Rejections org ${run}`, slug: `rejections-org-${run}` },
      })
    ).id
    petition = {
      active: await makePetition('active'),
      draft: await makePetition('draft'),
      closed: await makePetition('archived'),
    }
    const [active, draft, closed] = await Promise.all([
      makeTarget('active'),
      makeTarget('draft'),
      makeTarget('archived'),
    ])
    target = { active, draft, closed }
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'magic-links',
      where: { email: { contains: `rejections-${run}` } },
    })
    await payload.delete({
      collection: 'campaign-targets',
      where: {
        campaign: {
          in: created.filter((c) => c.collection === 'interpellations').map((c) => c.id),
        },
      },
    })
    for (const { collection, id } of created) await payload.delete({ collection, id })
    await payload.delete({ collection: 'organizations', id: orgId })
  })

  afterEach(async () => {
    await payload.delete({ collection: 'magic-links', where: { email: { equals: email } } })
  })

  const sign = (id: number, body: Record<string, unknown> = {}) =>
    callEndpoint(payload, signPetition, { email, pseudo: 'Alex', ...body }, { id })

  const interpellate = (on: Target, body: Record<string, unknown> = {}) =>
    callEndpoint(
      payload,
      submitInterpellation,
      { email, pseudo: 'Alex', channelId: on.channelId, ...body },
      { id: on.id },
    )

  describe('/api/petitions/:id/sign', () => {
    it('404s on a draft petition and an unknown id', async () => {
      expect((await sign(petition.draft)).status).toBe(404)
      expect((await sign(unknownId)).status).toBe(404)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it('400s on a closed petition and writes no link', async () => {
      expect((await sign(petition.closed)).status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it.each([
      ['email', { email: '' }],
      ['pseudo', { pseudo: '  ' }],
    ])('400s on a missing %s and writes no link', async (_name, body) => {
      expect((await sign(petition.active, body)).status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it('never stores a label sent by the client', async () => {
      const { data } = await sign(petition.active, {
        responses: [{ index: 0, value: '69001', label: 'FORGED' }],
        label: 'FORGED',
      })
      expect(data.status).toBe('link-sent')

      const [link] = await linksFor(email)
      expect(JSON.stringify(link.intent)).not.toContain('FORGED')
      expect((link.intent.payload as { responses: unknown[] }).responses).toEqual([
        { label: 'Code postal', value: '69001' },
      ])
    })
  })

  describe('/api/campaign-targets/:id/interpellate', () => {
    it('404s on the target of a draft campaign and on an unknown id', async () => {
      expect((await interpellate(target.draft)).status).toBe(404)
      expect((await interpellate({ id: unknownId, channelId: 'x' })).status).toBe(404)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it('400s on a closed campaign and writes no link', async () => {
      const { status } = await interpellate(target.closed)
      expect(status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it('400s on an unknown channelId', async () => {
      expect((await interpellate(target.active, { channelId: 'nope' })).status).toBe(400)
      expect((await interpellate(target.active, { channelId: undefined })).status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it.each([
      ['email', { email: '' }],
      ['pseudo', { pseudo: '  ' }],
    ])('400s on a missing %s and writes no link', async (_name, body) => {
      expect((await interpellate(target.active, body)).status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it('never stores a label sent by the client', async () => {
      const { data } = await interpellate(target.active, {
        feedback: [{ index: 0, value: 'ok', label: 'FORGED' }],
        channelType: 'FORGED',
      })
      expect(data.status).toBe('link-sent')

      const [link] = await linksFor(email)
      expect(JSON.stringify(link.intent)).not.toContain('FORGED')
      const stored = link.intent.payload as { feedback: unknown[]; channelType: string }
      expect(stored.feedback).toEqual([{ label: 'Retour', value: 'ok' }])
      expect(stored.channelType).toBe('email')
    })
  })
})
