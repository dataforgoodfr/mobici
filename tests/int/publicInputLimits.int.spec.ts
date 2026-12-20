import { createLocalReq, getPayload, type Endpoint, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { requestMagicLink } from '@/endpoints/magicLink'
import { signPetition } from '@/endpoints/signPetition'
import { submitInterpellation } from '@/endpoints/submitInterpellation'
import { snapshotAnswers, type Answer } from '@/lib/answers'
import {
  MAX_ANSWER_LENGTH,
  MAX_CITY_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_PSEUDO_LENGTH,
} from '@/lib/limits'
import config from '@/payload.config'

const tooLong = (max: number): string => 'a'.repeat(max + 1)

describe('snapshotAnswers', () => {
  const fields = [{ label: 'Code postal' }, { label: null }, { label: 'Métier' }]

  it('drops an unknown, negative or non-numeric index, and an unlabelled field', () => {
    const raw = [3, -1, 0.5, '0', null, 'length', 1].map((index) => ({ index, value: 'x' }))
    expect(snapshotAnswers(fields, raw)).toBeUndefined()
  })

  it('drops a non-string or blank value', () => {
    const raw = [42, null, '', '   ', ['x']].map((value) => ({ index: 0, value }))
    expect(snapshotAnswers(fields, raw)).toBeUndefined()
  })

  it('keeps one answer per field, the last one, trimmed, in field order', () => {
    const raw = [
      { index: 2, value: 'boulanger' },
      { index: 0, value: '35000' },
      { index: 0, value: ' 69001 ' },
      { index: 0, value: ' ' },
    ]
    expect(snapshotAnswers(fields, raw)).toEqual([
      { label: 'Code postal', value: '69001' },
      { label: 'Métier', value: 'boulanger' },
    ])
  })

  it('accepts an answer at the limit once trimmed, and refuses one over it', () => {
    const atLimit = 'a'.repeat(MAX_ANSWER_LENGTH)
    expect(snapshotAnswers(fields, [{ index: 0, value: ` ${atLimit} ` }])).toEqual([
      { label: 'Code postal', value: atLimit },
    ])
    expect(snapshotAnswers(fields, [{ index: 0, value: tooLong(MAX_ANSWER_LENGTH) }])).toBeNull()
  })
})

describe('public input limits', () => {
  const run = Date.now()
  const email = `limits-${run}@example.com`

  let payload: Payload
  let orgId: number
  let petitionId: number
  let campaignId: number
  let targetId: number
  let channelId: string
  let citizenId: number

  /** Calls a custom endpoint as the HTTP layer would, anonymous unless `user` is given. */
  const post = async (
    endpoint: Endpoint,
    body: Record<string, unknown>,
    { id, citizen }: { id?: number; citizen?: number } = {},
  ) => {
    const req = await createLocalReq({}, payload)
    if (citizen) {
      req.user = {
        ...(await payload.findByID({ collection: 'citizens', id: citizen })),
        collection: 'citizens',
      }
    }
    req.routeParams = { id }
    req.json = async () => body
    const response = await endpoint.handler(req)
    return { status: response.status, data: await response.json() }
  }

  const linksFor = async (address: string) =>
    (await payload.find({ collection: 'magic-links', where: { email: { equals: address } } })).docs

  beforeAll(async () => {
    payload = await getPayload({ config: await config })

    orgId = (
      await payload.create({
        collection: 'organizations',
        data: { name: `Limits org ${run}`, slug: `limits-org-${run}` },
      })
    ).id
    petitionId = (
      await payload.create({
        collection: 'petitions',
        data: {
          organization: orgId,
          slug: `limits-petition-${run}`,
          status: 'active',
          title: 'Pétition',
          additionalFields: [{ label: 'Code postal' }, { label: 'Métier' }],
        },
      })
    ).id
    campaignId = (
      await payload.create({
        collection: 'interpellations',
        data: {
          organization: orgId,
          slug: `limits-campaign-${run}`,
          status: 'active',
          title: 'Campagne',
        },
      })
    ).id
    const target = await payload.create({
      collection: 'campaign-targets',
      data: {
        campaign: campaignId,
        firstName: 'Alix',
        lastName: 'Dupont',
        role: 'Sénatrice',
        channels: [
          { type: 'email', value: 'alix@example.com', feedbackFields: [{ label: 'Retour' }] },
        ],
      },
    })
    targetId = target.id
    channelId = target.channels?.[0]?.id ?? ''
    citizenId = (
      await payload.create({
        collection: 'citizens',
        data: { email: `limits-${run}-citizen@example.com`, pseudo: 'Alex' },
      })
    ).id
  })

  afterAll(async () => {
    const mine = { contains: `limits-${run}` }
    await payload.delete({ collection: 'magic-links', where: { email: mine } })
    await payload.delete({
      collection: 'petition-signatures',
      where: { petition: { equals: petitionId } },
    })
    await payload.delete({
      collection: 'interpellation-submissions',
      where: { campaign: { equals: campaignId } },
    })
    await payload.delete({ collection: 'citizens', where: { email: mine } })
    await payload.delete({ collection: 'campaign-targets', id: targetId })
    await payload.delete({ collection: 'interpellations', id: campaignId })
    await payload.delete({ collection: 'petitions', id: petitionId })
    await payload.delete({ collection: 'organizations', id: orgId })
  })

  // So one test leaving a link behind cannot fail the next.
  afterEach(async () => {
    await payload.delete({ collection: 'magic-links', where: { email: { equals: email } } })
  })

  const sign = (body: Record<string, unknown>, citizen?: number) =>
    post(signPetition, { email, pseudo: 'Alex', ...body }, { id: petitionId, citizen })

  const interpellate = (body: Record<string, unknown>) =>
    post(submitInterpellation, { email, pseudo: 'Alex', channelId, ...body }, { id: targetId })

  const longAnswer = [{ index: 0, value: tooLong(MAX_ANSWER_LENGTH) }]

  it.each([
    ['login, pseudo', () => post(requestMagicLink, { email, pseudo: tooLong(MAX_PSEUDO_LENGTH) })],
    ['sign, pseudo', () => sign({ pseudo: tooLong(MAX_PSEUDO_LENGTH) })],
    ['sign, city', () => sign({ city: tooLong(MAX_CITY_LENGTH) })],
    ['sign, answer', () => sign({ responses: longAnswer })],
    ['interpellate, pseudo', () => interpellate({ pseudo: tooLong(MAX_PSEUDO_LENGTH) })],
    ['interpellate, answer', () => interpellate({ feedback: longAnswer })],
  ])('refuses an over-long value and writes no link (%s)', async (_name, call) => {
    const { status, data } = await call()

    expect(status).toBe(400)
    expect(data.error).toMatch(/trop long/)
    expect(await linksFor(email)).toHaveLength(0)
  })

  it('refuses an over-long email and writes no link', async () => {
    const address = `limits-${run}@${'a'.repeat(60)}.${'b'.repeat(MAX_EMAIL_LENGTH)}.com`

    const { status } = await post(requestMagicLink, { email: address, pseudo: 'Alex' })

    expect(status).toBe(400)
    expect(await linksFor(address)).toHaveLength(0)
  })

  it('refuses an over-long city from a signed-in citizen too', async () => {
    const { status } = await sign({ city: tooLong(MAX_CITY_LENGTH) }, citizenId)

    expect(status).toBe(400)
    const { totalDocs } = await payload.count({
      collection: 'petition-signatures',
      where: { citizen: { equals: citizenId } },
    })
    expect(totalDocs).toBe(0)
  })

  it('accepts values at the limits', async () => {
    const address = `limits-${run}-max@example.com`

    const { data } = await sign({
      email: address,
      pseudo: 'p'.repeat(MAX_PSEUDO_LENGTH),
      city: 'c'.repeat(MAX_CITY_LENGTH),
      responses: [{ index: 0, value: 'a'.repeat(MAX_ANSWER_LENGTH) }],
    })

    expect(data.status).toBe('link-sent')
    expect(await linksFor(address)).toHaveLength(1)
  })

  it.each([
    ['sign', sign],
    ['interpellate', interpellate],
  ])('refuses a second link for the same address (%s)', async (_name, call) => {
    expect((await call({})).data.status).toBe('link-sent')

    expect((await call({})).status).toBe(429)
    expect(await linksFor(email)).toHaveLength(1)
  })

  it('stores at most one answer per field, however many are sent', async () => {
    const address = `limits-${run}-flood@example.com`
    const flood = Array.from({ length: 5000 }, (_, i) => ({ index: i % 2, value: `v${i}` }))

    await sign({ email: address, responses: flood })

    const [link] = await linksFor(address)
    expect((link.intent.payload as { responses: unknown[] }).responses).toEqual([
      { label: 'Code postal', value: 'v4998' },
      { label: 'Métier', value: 'v4999' },
    ])
  })

  const createSignatureRow = (data: { city?: string; responses?: Answer[] }) =>
    payload.create({
      collection: 'petition-signatures',
      data: { citizen: citizenId, petition: petitionId, ...data },
    })

  const longRow = [{ label: 'x', value: tooLong(MAX_ANSWER_LENGTH) }]

  it.each([
    [
      'Pseudo',
      () =>
        payload.create({
          collection: 'citizens',
          data: { email: `limits-${run}-b@example.com`, pseudo: tooLong(MAX_PSEUDO_LENGTH) },
        }),
    ],
    ['City', () => createSignatureRow({ city: tooLong(MAX_CITY_LENGTH) })],
    ['Responses 1 > Value', () => createSignatureRow({ responses: longRow })],
    [
      'Feedback 1 > Value',
      () =>
        payload.create({
          collection: 'interpellation-submissions',
          data: {
            citizen: citizenId,
            target: targetId,
            campaign: campaignId,
            channelId,
            channelType: 'email',
            feedback: longRow,
          },
        }),
    ],
  ])('the collection backstop refuses an over-long « %s »', async (field, write) => {
    await expect(write()).rejects.toThrow(`invalid: ${field}`)
  })
})
