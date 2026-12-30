import {
  APIError,
  commitTransaction,
  initTransaction,
  killTransaction,
  type Endpoint,
  type PayloadRequest,
  type Where,
} from 'payload'
import sharp from 'sharp'

import type { CampaignStatus } from '@/fields/campaign'
import { slugify } from '@/fields/slug'
import { getDashboardAccess } from '@/lib/auth/dashboard'
import {
  readCampaignForm,
  toCampaignForm,
  toStoredDate,
  validateCampaignForm,
  type CampaignForm,
  type CampaignFormErrors,
} from '@/lib/campaignForm'
import { getManagedInterpellation } from '@/lib/campaigns'
import { MAX_PHOTO_BYTES } from '@/lib/limits'
import type { ManagedOrganization } from '@/lib/memberships'
import { isSameOrigin, readJsonBody } from '@/lib/request'
import type { Interpellation } from '@/payload-types'

/** The texts are capped by the form's own limits: this only stops a body from filling memory. */
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 1024 * 1024

/** The dashboard only writes French. English stays in the admin panel. */
const LOCALE = 'fr'

const refuse = (error: string, errors?: CampaignFormErrors): Response =>
  Response.json({ error, errors }, { status: 400 })

const requireOrganizations = async (req: PayloadRequest): Promise<ManagedOrganization[]> => {
  if (!isSameOrigin(req)) throw new APIError('Forbidden', 403)
  const access = await getDashboardAccess(req.payload, req.headers)
  if (!access) throw new APIError('Not signed in', 401)
  return access.organizations
}

const requireCampaign = async (req: PayloadRequest): Promise<Interpellation> => {
  const organizations = await requireOrganizations(req)
  const campaign = await getManagedInterpellation(req.payload, organizations, req.routeParams?.id)
  if (!campaign) throw new APIError('Not found', 404)
  return campaign
}

const inTransaction = async <T>(req: PayloadRequest, write: () => Promise<T>): Promise<T> => {
  const isOwner = await initTransaction(req)
  try {
    const result = await write()
    if (isOwner) await commitTransaction(req)
    return result
  } catch (error) {
    if (isOwner) await killTransaction(req)
    throw error
  }
}

/** Follows the name, with a number when another campaign of the organization has it. */
const freeSlug = async (
  req: PayloadRequest,
  { title, organization, self }: { title: string; organization: number; self?: number },
): Promise<string> => {
  const base = slugify(title) || 'campagne'
  const where: Where = { organization: { equals: organization }, slug: { like: base } }
  const options = { where, select: { slug: true }, depth: 0, pagination: false, req } as const
  const interpellations = await req.payload.find({ collection: 'interpellations', ...options })
  const petitions = await req.payload.find({ collection: 'petitions', ...options })

  const taken = new Set(
    [...interpellations.docs.filter(({ id }) => id !== self), ...petitions.docs].map(
      ({ slug }) => slug,
    ),
  )
  let slug = base
  for (let suffix = 2; taken.has(slug); suffix++) slug = `${base}-${suffix}`
  return slug
}

type Photo = { data: Buffer; name: string; mimetype: string; size: number }

/** Checked on its content: its name and its type come from the browser. */
const readPhoto = async (file: File): Promise<Photo | string> => {
  if (file.size > MAX_PHOTO_BYTES) return 'Le visuel dépasse 5 Mo.'
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()))
    const { format } = await image.metadata()
    if (!['jpeg', 'png', 'webp'].includes(format)) return 'Le visuel doit être en JPG, PNG ou WebP.'

    // Encoded again to drop its metadata: a phone's photo says where it was taken.
    const { data, info } = await image.autoOrient().toBuffer({ resolveWithObject: true })
    if (info.width <= info.height) return 'Le visuel doit être au format paysage.'
    // Unique, because Payload writes the file before the database refuses a name taken meanwhile.
    const name = `${crypto.randomUUID()}.${format}`
    return { data, name, mimetype: `image/${format}`, size: data.length }
  } catch {
    return "Ce fichier n'est pas une image lisible."
  }
}

const toDocument = (form: CampaignForm, campaign?: Interpellation) => {
  const messages = campaign?.defaultMessages ?? []
  const keyDateIds = new Set(campaign?.timeline?.map(({ id }) => id))
  const edited = form.messages.map((message) => ({
    ...message,
    // Rows keep their id, or their English version would be lost.
    id: messages.find((row) => row.channelType === message.channelType)?.id,
  }))
  const editedIds = new Set(edited.map(({ id }) => id))
  const channels = new Set(form.messages.map(({ channelType }) => channelType))

  return {
    title: form.title,
    context: form.context,
    stakes: form.stakes,
    demand: form.demand,
    startDate: toStoredDate(form.startDate),
    endDate: toStoredDate(form.endDate),
    // An id from another campaign, or sent twice, is dropped: the row is a new one.
    timeline: form.timeline.map((row) => ({
      ...row,
      id: row.id && keyDateIds.delete(row.id) ? row.id : undefined,
    })),
    defaultMessages: [
      ...edited,
      // The admin panel allows several messages per channel, the dashboard shows the first.
      ...messages.filter(({ id, channelType }) => channels.has(channelType) && !editedIds.has(id)),
    ],
  }
}

/**
 * Creates or updates, visual included, from a multipart body: `form` (JSON), `photo` (a file)
 * and `removePhoto`. One request, so that a campaign is never half saved.
 */
const save = async (
  req: PayloadRequest,
  organization: number,
  campaign?: Interpellation,
): Promise<Response> => {
  if (Number(req.headers.get('content-length')) > MAX_BODY_BYTES) {
    return refuse('Le visuel dépasse 5 Mo.', { photo: 'Le visuel dépasse 5 Mo.' })
  }

  const body = await req.formData?.().catch(() => null)
  let posted: unknown
  try {
    posted = JSON.parse(String(body?.get('form')))
  } catch {
    throw new APIError('Invalid form', 400)
  }

  const form = readCampaignForm(posted)
  const status = campaign?.status ?? 'draft'
  const errors = validateCampaignForm(form, status)

  const file = body?.get('photo')
  const photo = file instanceof File ? await readPhoto(file) : null
  if (typeof photo === 'string') errors.photo = photo
  if (typeof photo === 'string' || Object.keys(errors).length > 0) {
    return refuse("La campagne n'est pas enregistrée : vérifiez les champs signalés.", errors)
  }

  if (campaign) {
    // Receiving a visual can take long enough for someone else to publish.
    const { status: current } = await req.payload.findByID({
      collection: 'interpellations',
      id: campaign.id,
      select: { status: true },
    })
    if (current !== status) return refuse('La campagne a changé de statut. Rechargez la page.')
  }

  const doc = await inTransaction(req, async () => {
    const data = {
      ...toDocument(form, campaign),
      // Once published, the address has been shared: it no longer changes.
      slug:
        campaign && status !== 'draft'
          ? campaign.slug
          : await freeSlug(req, { title: form.title, organization, self: campaign?.id }),
      // shortcut: a replaced visual stays in `media`, clean up once storage matters.
      ...(photo && {
        photo: (
          await req.payload.create({
            collection: 'media',
            data: { alt: form.title },
            file: photo,
            req,
          })
        ).id,
      }),
      ...(!photo && body?.get('removePhoto') === 'true' && { photo: null }),
    }

    return campaign
      ? req.payload.update({
          collection: 'interpellations',
          id: campaign.id,
          data,
          locale: LOCALE,
          req,
        })
      : req.payload.create({
          collection: 'interpellations',
          data: { ...data, organization, status: 'draft' },
          locale: LOCALE,
          req,
        })
  })

  return Response.json({
    id: doc.id,
    slug: doc.slug,
    keyDateIds: (doc.timeline ?? []).map(({ id }) => id),
  })
}

/** Mounted on the organization, because there is no campaign yet to carry it. */
export const createInterpellation: Endpoint = {
  path: '/:id/interpellations',
  method: 'post',
  handler: async (req) => {
    const organizations = await requireOrganizations(req)
    const organization = organizations.find(({ id }) => id === Number(req.routeParams?.id))
    if (!organization) throw new APIError('Not found', 404)
    return save(req, organization.id)
  },
}

export const saveInterpellation: Endpoint = {
  path: '/:id/edit',
  method: 'post',
  handler: async (req) => {
    const campaign = await requireCampaign(req)
    const { organization } = campaign
    return save(req, typeof organization === 'object' ? organization.id : organization, campaign)
  },
}

const countSubmissions = async (req: PayloadRequest, campaign: number): Promise<number> => {
  // Counted live rather than read from `submissionCount`, a denormalised cache.
  const { totalDocs } = await req.payload.count({
    collection: 'interpellation-submissions',
    where: { campaign: { equals: campaign } },
    req,
  })
  return totalDocs
}

/** Where each status can go from. `upcoming` is only set in the admin panel. */
const ALLOWED_FROM: Partial<Record<CampaignStatus, CampaignStatus[]>> = {
  active: ['draft', 'upcoming', 'archived'],
  draft: ['upcoming', 'active', 'archived'],
  archived: ['upcoming', 'active'],
}

export const setInterpellationStatus: Endpoint = {
  path: '/:id/status',
  method: 'post',
  handler: async (req) => {
    const campaign = await requireCampaign(req)
    const { status: posted } = await readJsonBody(req)
    const status = (['active', 'draft', 'archived'] as const).find((value) => value === posted)
    if (!status || !ALLOWED_FROM[status]?.includes(campaign.status)) {
      return refuse("Ce changement n'est pas possible. Rechargez la page.")
    }

    if (status === 'active') {
      const errors = validateCampaignForm(toCampaignForm(campaign), status)
      if (Object.keys(errors).length > 0) {
        return refuse("La campagne n'est pas publiée : vérifiez les champs signalés.", errors)
      }
    }
    if (status === 'draft' && (await countSubmissions(req, campaign.id)) > 0) {
      return refuse(
        'Des citoyen·nes ont déjà interpellé : la campagne ne peut plus repasser en brouillon. Vous pouvez l’archiver.',
      )
    }

    await req.payload.update({
      collection: 'interpellations',
      id: campaign.id,
      data: { status, slug: campaign.slug },
      locale: LOCALE,
      req,
    })
    return Response.json({ status })
  },
}

export const deleteDraftInterpellation: Endpoint = {
  path: '/:id/draft',
  method: 'delete',
  handler: async (req) => {
    const campaign = await requireCampaign(req)
    if (campaign.status !== 'draft') return refuse('Seul un brouillon peut être supprimé.')
    if ((await countSubmissions(req, campaign.id)) > 0) {
      return refuse(
        'Des citoyen·nes ont déjà interpellé : cette campagne ne peut pas être supprimée.',
      )
    }

    await inTransaction(req, async () => {
      // First: `campaign-targets.campaign` is required, so the database refuses while one is left.
      await req.payload.delete({
        collection: 'campaign-targets',
        where: { campaign: { equals: campaign.id } },
        req,
      })
      await req.payload.delete({ collection: 'interpellations', id: campaign.id, req })
    })
    return Response.json({ deleted: true })
  },
}
