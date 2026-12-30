import { getPayload, type Endpoint, type Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createInterpellation,
  deleteDraftInterpellation,
  saveInterpellation,
  setInterpellationStatus,
} from '@/endpoints/manageInterpellation'
import { EMPTY_CAMPAIGN_FORM, type CampaignForm } from '@/lib/campaignForm'
import type { Interpellation } from '@/payload-types'
import config from '@/payload.config'

import { callEndpoint } from '../helpers/callEndpoint'
import { richText } from '../helpers/richText'

const run = Date.now()
const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin' }

let payload: Payload
let organization: number
let otherOrganization: number
let campaigner: number
let otherCampaigner: number
let citizen: number

const complete: CampaignForm = {
  ...EMPTY_CAMPAIGN_FORM,
  title: `Campagne ${run}`,
  context: richText('Contexte'),
  demand: richText('Objectif'),
}

const image = (width: number, height: number, format: 'jpeg' | 'gif' = 'jpeg') =>
  sharp({ create: { width, height, channels: 3, background: '#7642df' } })
    .withExif({ IFD0: { Copyright: 'secret-place' } })
    .toFormat(format)
    .toBuffer()

type Extra = { photo?: Buffer; removePhoto?: boolean; as?: number }

const toFormData = (form: unknown, { photo, removePhoto }: Extra = {}) => {
  const formData = new FormData()
  formData.set('form', JSON.stringify(form))
  if (photo)
    formData.set('photo', new File([new Uint8Array(photo)], 'x.png', { type: 'image/png' }))
  if (removePhoto) formData.set('removePhoto', 'true')
  return formData
}

const send = (endpoint: Endpoint, id: number, form: unknown, extra: Extra = {}) =>
  callEndpoint(
    payload,
    endpoint,
    {},
    {
      id,
      citizen: extra.as ?? campaigner,
      formData: toFormData(form, extra),
      headers: SAME_ORIGIN,
    },
  )

const create = (form: CampaignForm, extra?: Extra) =>
  send(createInterpellation, organization, form, extra)
const save = (id: number, form: CampaignForm, extra?: Extra) =>
  send(saveInterpellation, id, form, extra)
const setStatus = (id: number, status: string) =>
  callEndpoint(
    payload,
    setInterpellationStatus,
    { status },
    { id, citizen: campaigner, headers: SAME_ORIGIN },
  )
const remove = (id: number) =>
  callEndpoint(
    payload,
    deleteDraftInterpellation,
    {},
    { id, citizen: campaigner, headers: SAME_ORIGIN },
  )

const read = (id: number, locale: 'fr' | 'en' = 'fr'): Promise<Interpellation> =>
  payload.findByID({ collection: 'interpellations', id, locale, depth: 1 })

const addTarget = (campaign: number) =>
  payload.create({
    collection: 'campaign-targets',
    data: {
      campaign,
      firstName: 'Alix',
      lastName: 'Dupont',
      role: 'Députée',
      channels: [{ type: 'email', value: 'alix@example.com' }],
    },
  })

const interpellate = async (campaign: number) => {
  const target = await addTarget(campaign)
  await payload.create({
    collection: 'interpellation-submissions',
    data: {
      citizen,
      target: target.id,
      campaign,
      channelId: target.channels![0].id!,
      channelType: 'email',
    },
  })
}

describe('campaign dashboard', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const newOrganization = async (name: string) =>
      (
        await payload.create({
          collection: 'organizations',
          data: { name, slug: `dash-${name}-${run}` },
        })
      ).id
    const newAccount = async (name: string, member?: number) => {
      const { id } = await payload.create({
        collection: 'accounts',
        data: { email: `dash-${name}-${run}@example.com`, pseudo: name },
      })
      if (member) {
        await payload.create({
          collection: 'memberships',
          data: { account: id, organization: member, source: 'admin' },
        })
      }
      return id
    }
    organization = await newOrganization('a')
    otherOrganization = await newOrganization('b')
    campaigner = await newAccount('campaigner', organization)
    otherCampaigner = await newAccount('other', otherOrganization)
    citizen = await newAccount('citizen')
  })

  afterAll(async () => {
    const ofRun = { 'campaign.organization': { in: [organization, otherOrganization] } }
    await payload.delete({ collection: 'interpellation-submissions', where: ofRun })
    await payload.delete({ collection: 'campaign-targets', where: ofRun })
    const where = { organization: { in: [organization, otherOrganization] } }
    await payload.delete({ collection: 'interpellations', where })
    await payload.delete({ collection: 'petitions', where })
    await payload.delete({ collection: 'media', where: { alt: { contains: String(run) } } })
    await payload.delete({
      collection: 'accounts',
      where: { id: { in: [campaigner, otherCampaigner, citizen] } },
    })
    await payload.delete({
      collection: 'organizations',
      where: { id: { in: [organization, otherOrganization] } },
    })
  })

  describe('refusals', () => {
    let draft: number
    beforeAll(async () => {
      draft = (await create({ ...complete, title: `Refus ${run}` })).data.id
    })

    const endpoints: [string, Endpoint, () => number, Record<string, unknown>][] = [
      ['create', createInterpellation, () => organization, {}],
      ['save', saveInterpellation, () => draft, {}],
      ['status', setInterpellationStatus, () => draft, { status: 'active' }],
      ['delete', deleteDraftInterpellation, () => draft, {}],
    ]

    it.each(endpoints)('%s: only a member, from our own pages', async (_, endpoint, id, body) => {
      const call = async (account?: number, headers: Record<string, string> = SAME_ORIGIN) =>
        (
          await callEndpoint(payload, endpoint, body, {
            id: id(),
            citizen: account,
            headers,
            formData: toFormData({ ...complete, title: `Piraté ${run}` }),
          })
        ).status

      expect(await call()).toBe(401)
      expect(await call(citizen)).toBe(404)
      expect(await call(otherCampaigner)).toBe(404)
      expect(await call(campaigner, { 'sec-fetch-site': 'cross-site' })).toBe(403)

      expect(await read(draft)).toMatchObject({ title: `Refus ${run}`, status: 'draft' })
      const { totalDocs } = await payload.count({
        collection: 'interpellations',
        where: { title: { equals: `Piraté ${run}` } },
      })
      expect(totalDocs).toBe(0)
    })

    it('ignores an organization or a status posted with the form', async () => {
      const { data } = await create({
        ...complete,
        organization: otherOrganization,
        status: 'active',
      } as CampaignForm)
      const doc = await read(data.id)
      expect(doc.status).toBe('draft')
      expect((doc.organization as { id: number }).id).toBe(organization)
    })
  })

  describe('address', () => {
    it('follows the name of a draft, stays once published, and follows again as a draft', async () => {
      const { data } = await create({ ...complete, title: `Première ${run}` })
      expect(data.slug).toBe(`premiere-${run}`)

      expect((await save(data.id, { ...complete, title: `Deux ${run}` })).data.slug).toBe(
        `deux-${run}`,
      )
      expect((await setStatus(data.id, 'active')).status).toBe(200)
      expect((await save(data.id, { ...complete, title: `Trois ${run}` })).data.slug).toBe(
        `deux-${run}`,
      )
      await setStatus(data.id, 'draft')
      expect((await save(data.id, { ...complete, title: `Trois ${run}` })).data.slug).toBe(
        `trois-${run}`,
      )
    })

    it('gets a number when an interpellation or a petition has it, and keeps it when saved again', async () => {
      const title = `Partage ${run}`
      await payload.create({
        collection: 'petitions',
        data: { organization, title, slug: `partage-${run}`, status: 'draft' },
      })
      const second = (await create({ ...complete, title })).data
      const third = (await create({ ...complete, title })).data
      expect([second.slug, third.slug]).toEqual([`partage-${run}-2`, `partage-${run}-3`])
      expect((await save(third.id, { ...complete, title })).data.slug).toBe(`partage-${run}-3`)
    })
  })

  describe('saving', () => {
    it('keeps everything it was given', async () => {
      const { data } = await create({
        ...complete,
        stakes: richText('Enjeux'),
        startDate: '2027-03-01',
        endDate: '2027-04-01',
        timeline: [{ label: 'Vote', dateLabel: 'Mars', state: 'current' }],
        messages: [{ channelType: 'email', subject: 'Objet', body: 'Bonjour {lastName}' }],
      })
      expect(await read(data.id)).toMatchObject({
        stakes: richText('Enjeux'),
        startDate: '2027-03-01T12:00:00.000Z',
        endDate: '2027-04-01T12:00:00.000Z',
        timeline: [{ label: 'Vote', dateLabel: 'Mars', state: 'current' }],
        defaultMessages: [{ channelType: 'email', subject: 'Objet', body: 'Bonjour {lastName}' }],
      })
    })

    it('keeps the English version, and a second message written in the admin panel', async () => {
      const form: CampaignForm = {
        ...complete,
        timeline: [{ label: 'Vote', dateLabel: 'Mars', state: 'current' }],
        messages: [{ channelType: 'email', subject: 'Objet', body: 'Bonjour' }],
      }
      const { data } = await create(form)
      const { timeline, defaultMessages } = await read(data.id)
      await payload.update({
        collection: 'interpellations',
        id: data.id,
        data: { defaultMessages: [...defaultMessages!, { channelType: 'email', body: 'Second' }] },
        locale: 'fr',
      })
      const both = (await read(data.id)).defaultMessages!
      await payload.update({
        collection: 'interpellations',
        id: data.id,
        data: {
          title: 'English title',
          timeline: [{ ...timeline![0], label: 'Ballot' }],
          defaultMessages: [{ ...both[0], body: 'Hello' }, both[1]],
        },
        locale: 'en',
      })

      await save(data.id, {
        ...form,
        timeline: [
          { label: 'Avant', dateLabel: '', state: 'done' },
          { ...form.timeline[0], id: data.keyDateIds[0], label: 'Vote final' },
        ],
        messages: [{ channelType: 'email', subject: 'Objet', body: 'Bonsoir' }],
      })

      const french = await read(data.id)
      expect(french.timeline!.map(({ label }) => label)).toEqual(['Avant', 'Vote final'])
      expect(french.defaultMessages!.map(({ body }) => body)).toEqual(['Bonsoir', 'Second'])
      const english = await read(data.id, 'en')
      expect(english.title).toBe('English title')
      expect(english.timeline![1].label).toBe('Ballot')
      expect(english.defaultMessages![0].body).toBe('Hello')
    })

    it("does not take over another campaign's key date, nor the same one twice", async () => {
      const row = { label: 'Vote', dateLabel: '', state: 'done' as const }
      const victim = (await create({ ...complete, timeline: [row] })).data
      const [stolen] = victim.keyDateIds
      const mine = (await create({ ...complete, timeline: [row] })).data
      const [own] = mine.keyDateIds

      const { status, data } = await save(mine.id, {
        ...complete,
        timeline: [
          { ...row, id: stolen },
          { ...row, id: own },
          { ...row, id: own },
        ],
      })
      expect(status).toBe(200)
      expect(data.keyDateIds[1]).toBe(own)
      expect(new Set([stolen, ...data.keyDateIds]).size).toBe(4)
      expect((await read(victim.id)).timeline).toHaveLength(1)
    })

    it('checks the limits on the server, and the required texts once published', async () => {
      const { data } = await create(complete)
      const long = await save(data.id, { ...complete, title: 'a'.repeat(101) })
      expect(long).toMatchObject({ status: 400, data: { errors: { title: expect.any(String) } } })

      const incomplete = { ...complete, context: null }
      expect((await save(data.id, incomplete)).status).toBe(200)
      expect(await setStatus(data.id, 'active')).toMatchObject({
        status: 400,
        data: { errors: { context: expect.any(String) } },
      })
      await save(data.id, complete)
      expect((await setStatus(data.id, 'active')).status).toBe(200)
      expect((await save(data.id, incomplete)).status).toBe(400)
      expect((await read(data.id)).context).toEqual(complete.context)
    })
  })

  describe('visual', () => {
    it('is stored without its metadata, replaced, kept and removed', async () => {
      const original = await image(160, 100)
      expect(original.includes('secret-place')).toBe(true)
      const { data } = await create(complete, { photo: original })

      const { photo } = await read(data.id)
      expect(photo).toMatchObject({ alt: complete.title, width: 160, mimeType: 'image/jpeg' })
      const { filename } = photo as { filename: string }
      expect((await sharp(`media/${filename}`).metadata()).exif).toBeUndefined()

      await save(data.id, complete)
      expect((await read(data.id)).photo).toMatchObject({ width: 160 })
      await save(data.id, complete, { photo: await image(200, 100) })
      expect((await read(data.id)).photo).toMatchObject({ width: 200 })
      await save(data.id, complete, { removePhoto: true })
      expect((await read(data.id)).photo ?? null).toBeNull()
    })

    it('stays with its own campaign when several are saved at once', async () => {
      const widths = [200, 300, 400]
      const saved = await Promise.all(
        widths.map(async (width) => create(complete, { photo: await image(width, 100) })),
      )
      const stored = await Promise.all(
        saved.map(async ({ data }) => {
          const { filename } = (await read(data.id)).photo as { filename: string }
          return (await sharp(`media/${filename}`).metadata()).width
        }),
      )
      expect(stored).toEqual(widths)
    })

    it.each([
      ['a portrait', () => image(100, 160)],
      ['another format, whatever its name says', () => image(160, 100, 'gif')],
      ['a file that is no image', async () => Buffer.from('<svg onload="alert(1)"/>')],
      [
        'a file over 5 MB, even a valid one',
        async () => Buffer.concat([await image(160, 100), Buffer.alloc(5 * 1024 * 1024)]),
      ],
    ])('refuses %s, and saves nothing', async (_, build) => {
      const { data } = await create(complete)
      const { status, data: answer } = await save(
        data.id,
        { ...complete, title: `Autre ${run}` },
        { photo: await build() },
      )
      expect(status).toBe(400)
      expect(answer.errors).toHaveProperty('photo')
      expect((await read(data.id)).title).toBe(complete.title)
    })
  })

  describe('status', () => {
    it('archives, publishes again, and refuses anything else', async () => {
      const { id } = (await create(complete)).data
      expect((await setStatus(id, 'archived')).status).toBe(400)
      expect((await setStatus(id, 'upcoming')).status).toBe(400)
      for (const status of ['active', 'archived', 'active']) {
        expect((await setStatus(id, status)).status).toBe(200)
        expect((await read(id)).status).toBe(status)
      }
    })

    it('refuses a save when the campaign was published while the visual was received', async () => {
      const { id } = (await create(complete)).data
      const { status } = await callEndpoint(
        payload,
        saveInterpellation,
        {},
        {
          id,
          citizen: campaigner,
          headers: SAME_ORIGIN,
          formData: async () => {
            await setStatus(id, 'active')
            return toFormData({ ...complete, context: null })
          },
        },
      )
      expect(status).toBe(400)
      expect((await read(id)).context).toBeTruthy()
    })

    it('cannot go back to draft, nor be deleted, once a citizen has acted', async () => {
      const { id } = (await create(complete)).data
      await setStatus(id, 'active')
      await interpellate(id)
      expect((await setStatus(id, 'draft')).status).toBe(400)
      expect((await read(id)).status).toBe('active')

      // Only the admin panel can still do this.
      await payload.update({ collection: 'interpellations', id, data: { status: 'draft' } })
      expect((await remove(id)).status).toBe(400)
      expect(await read(id)).toBeTruthy()
    })
  })

  describe('deleting', () => {
    it('removes a draft with its officials', async () => {
      const { id } = (await create(complete)).data
      const target = await addTarget(id)
      expect((await remove(id)).status).toBe(200)
      await expect(read(id)).rejects.toThrow()
      await expect(
        payload.findByID({ collection: 'campaign-targets', id: target.id }),
      ).rejects.toThrow()
    })

    it('refuses a published campaign', async () => {
      const { id } = (await create(complete)).data
      await setStatus(id, 'active')
      expect((await remove(id)).status).toBe(400)
      expect(await read(id)).toBeTruthy()
    })
  })
})
