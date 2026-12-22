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

  type Target = { id: number; channelId: string }
  type Status = 'active' | 'draft' | 'upcoming' | 'archived'
  // Not active, but public: refused with a 400, unlike a draft's 404.
  const closed = ['upcoming', 'archived'] as const

  let payload: Payload
  let orgId: number
  let citizenId: number
  let petition: Record<Status, number>
  let target: Record<Status, Target>
  const created: { collection: 'petitions' | 'interpellations'; id: number }[] = []

  const makePetition = async (value: Status) => {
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

  const makeTarget = async (value: Status) => {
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
      upcoming: await makePetition('upcoming'),
      archived: await makePetition('archived'),
    }
    target = {
      active: await makeTarget('active'),
      draft: await makeTarget('draft'),
      upcoming: await makeTarget('upcoming'),
      archived: await makeTarget('archived'),
    }
    citizenId = (
      await payload.create({
        collection: 'accounts',
        data: { email: `rejections-${run}-citizen@example.com`, pseudo: 'Alex' },
      })
    ).id
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'magic-links',
      where: { email: { contains: `rejections-${run}` } },
    })
    await payload.delete({
      collection: 'accounts',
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
    // Nothing to delete when beforeAll failed before creating it.
    if (orgId) await payload.delete({ collection: 'organizations', id: orgId })
  })

  afterEach(async () => {
    await payload.delete({ collection: 'magic-links', where: { email: { equals: email } } })
    // The positive controls write as `citizenId`; the next test counts from zero.
    const mine = { citizen: { equals: citizenId } }
    await payload.delete({ collection: 'petition-signatures', where: mine })
    await payload.delete({ collection: 'interpellation-submissions', where: mine })
  })

  const sign = (id: number, body: Record<string, unknown> = {}, citizen?: number) =>
    callEndpoint(payload, signPetition, { email, pseudo: 'Alex', ...body }, { id, citizen })

  const interpellate = (on: Target, body: Record<string, unknown> = {}, citizen?: number) =>
    callEndpoint(
      payload,
      submitInterpellation,
      { email, pseudo: 'Alex', channelId: on.channelId, ...body },
      { id: on.id, citizen },
    )

  const rows = async (collection: 'petition-signatures' | 'interpellation-submissions') =>
    (await payload.find({ collection, where: { citizen: { equals: citizenId } } })).totalDocs

  describe('/api/petitions/:id/sign', () => {
    it('404s on a draft petition and an unknown id', async () => {
      expect((await sign(petition.draft)).status).toBe(404)
      expect((await sign(unknownId)).status).toBe(404)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it('404s a signed-in citizen on a draft petition: only admins see drafts', async () => {
      expect((await sign(petition.draft, {}, citizenId)).status).toBe(404)
      expect(await rows('petition-signatures')).toBe(0)
    })

    it('signs a signed-in citizen on an active petition (control for the counts below)', async () => {
      const { data } = await sign(petition.active, {}, citizenId)
      expect(data.status).toBe('signed')
      expect(await rows('petition-signatures')).toBe(1)
    })

    it.each(closed)('400s on an %s petition and writes no link', async (status) => {
      expect((await sign(petition[status])).status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it.each(closed)(
      '400s a signed-in citizen on an %s petition and signs nothing',
      async (status) => {
        expect((await sign(petition[status], {}, citizenId)).status).toBe(400)
        expect(await rows('petition-signatures')).toBe(0)
      },
    )

    it.each([
      ['email', { email: '' }],
      ['pseudo', { pseudo: '  ' }],
    ])('400s on a missing %s and writes no link', async (_name, body) => {
      const { status, data } = await sign(petition.active, body)
      // « requis »: collection validation would 400 too, but with another message.
      expect([status, data.error]).toEqual([400, expect.stringContaining('requis')])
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

    it('never stores a label sent by a signed-in citizen either', async () => {
      const { data } = await sign(
        petition.active,
        { responses: [{ index: 0, value: '69001', label: 'FORGED' }] },
        citizenId,
      )
      expect(data.status).toBe('signed')

      const [row] = (
        await payload.find({
          collection: 'petition-signatures',
          where: { citizen: { equals: citizenId } },
        })
      ).docs
      expect(row.responses?.map(({ label, value }) => ({ label, value }))).toEqual([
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

    it('404s a signed-in citizen on the target of a draft campaign', async () => {
      expect((await interpellate(target.draft, {}, citizenId)).status).toBe(404)
      expect(await rows('interpellation-submissions')).toBe(0)
    })

    it('counts a signed-in citizen on an active campaign (control for the counts below)', async () => {
      const { data } = await interpellate(target.active, {}, citizenId)
      expect(data.status).toBe('submitted')
      expect(await rows('interpellation-submissions')).toBe(1)
    })

    it.each(closed)('400s on an %s campaign and writes no link', async (status) => {
      expect((await interpellate(target[status])).status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it.each(closed)(
      '400s a signed-in citizen on an %s campaign and counts nothing',
      async (status) => {
        expect((await interpellate(target[status], {}, citizenId)).status).toBe(400)
        expect(await rows('interpellation-submissions')).toBe(0)
      },
    )

    it('400s on an unknown channelId', async () => {
      expect((await interpellate(target.active, { channelId: 'nope' })).status).toBe(400)
      expect((await interpellate(target.active, { channelId: undefined })).status).toBe(400)
      expect(await linksFor(email)).toHaveLength(0)
    })

    it.each([
      ['email', { email: '' }],
      ['pseudo', { pseudo: '  ' }],
    ])('400s on a missing %s and writes no link', async (_name, body) => {
      const { status, data } = await interpellate(target.active, body)
      expect([status, data.error]).toEqual([400, expect.stringContaining('requis')])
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

    it('never stores a label or channel type sent by a signed-in citizen either', async () => {
      const { data } = await interpellate(
        target.active,
        { feedback: [{ index: 0, value: 'ok', label: 'FORGED' }], channelType: 'FORGED' },
        citizenId,
      )
      expect(data.status).toBe('submitted')

      const [row] = (
        await payload.find({
          collection: 'interpellation-submissions',
          where: { citizen: { equals: citizenId } },
        })
      ).docs
      expect(row.channelType).toBe('email')
      expect(row.feedback?.map(({ label, value }) => ({ label, value }))).toEqual([
        { label: 'Retour', value: 'ok' },
      ])
    })
  })
})
