import {
  createLocalReq,
  getPayload,
  type Payload,
  type PayloadRequest,
  ValidationError,
} from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { signPetition } from '@/endpoints/signPetition'
import { consumeMagicLink, createMagicLink } from '@/lib/auth/magicLink'
import { createSignature, hasSigned } from '@/lib/signatures'
import config from '@/payload.config'

import { signedInHeaders } from '../helpers/signedInHeaders'

let payload: Payload
let req: PayloadRequest

/** Unique per run so repeated runs never collide on slugs or emails. */
const run = Date.now()

const orgSlug = `signing-org-${run}`
const petitionSlug = `signing-petition-${run}`

let orgId: number
let petitionId: number
let citizenId: number

/** The denormalised counter, read back straight from the petition row. */
const signatureCount = async (): Promise<number> => {
  const petition = await payload.findByID({ collection: 'petitions', id: petitionId, depth: 0 })
  return petition.signatureCount ?? 0
}

describe('petition signing', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)

    const org = await payload.create({
      collection: 'organizations',
      data: { name: `Signing org ${run}`, slug: orgSlug },
    })
    orgId = org.id

    const petition = await payload.create({
      collection: 'petitions',
      data: {
        organization: orgId,
        slug: petitionSlug,
        status: 'active',
        title: 'Pétition à signer',
        additionalFields: [{ label: 'Code postal', required: false }],
      },
    })
    petitionId = petition.id

    const citizen = await payload.create({
      collection: 'accounts',
      data: { email: `signing-${run}-a@example.com`, pseudo: 'Alex', emailVerified: true },
    })
    citizenId = citizen.id
  })

  // Even when a test fails half-way, its spy must not reach the next one.
  afterEach(() => {
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'petition-signatures',
      where: { petition: { equals: petitionId } },
    })
    await payload.delete({
      collection: 'accounts',
      where: { email: { contains: `signing-${run}` } },
    })
    await payload.delete({
      collection: 'magic-links',
      where: { email: { contains: `signing-${run}` } },
    })
    await payload.delete({ collection: 'petitions', id: petitionId })
    await payload.delete({ collection: 'organizations', id: orgId })
  })

  it('writes the city and response snapshot, and bumps the counter', async () => {
    expect(await hasSigned(payload, petitionId, citizenId)).toBe(false)
    const before = await signatureCount()

    await createSignature(req, citizenId, {
      petitionId,
      city: 'Rennes',
      responses: [{ label: 'Code postal', value: '35000' }],
    })

    expect(await signatureCount()).toBe(before + 1)
    expect(await hasSigned(payload, petitionId, citizenId)).toBe(true)

    const { docs } = await payload.find({
      collection: 'petition-signatures',
      where: { and: [{ petition: { equals: petitionId } }, { citizen: { equals: citizenId } }] },
      limit: 1,
    })
    expect(docs[0].city).toBe('Rennes')
    expect(docs[0].responses?.[0]).toMatchObject({ label: 'Code postal', value: '35000' })
  })

  it('rejects a second signature from the same citizen, and does not move the counter', async () => {
    const before = await signatureCount()

    await expect(createSignature(req, citizenId, { petitionId })).rejects.toThrow()

    expect(await signatureCount()).toBe(before)
  })

  /**
   * Makes the hook's count see nothing for both calls, as when two requests
   * arrive together — otherwise timing decides whether the database is reached.
   */
  const bothPassTheHook = () =>
    vi
      .spyOn(payload, 'count')
      .mockResolvedValueOnce({ totalDocs: 0 })
      .mockResolvedValueOnce({ totalDocs: 0 })

  const newCitizen = (suffix: string) =>
    payload.create({
      collection: 'accounts',
      data: { email: `signing-${run}-${suffix}@example.com`, pseudo: 'Noa', emailVerified: true },
    })
  const signatureRows = async (citizen: number): Promise<number> => {
    const { totalDocs } = await payload.count({
      collection: 'petition-signatures',
      where: { and: [{ petition: { equals: petitionId } }, { citizen: { equals: citizen } }] },
    })
    return totalDocs
  }

  it('writes one row when the same citizen signs twice at the same moment', async () => {
    const { id } = await newCitizen('race')
    const before = await signatureCount()

    bothPassTheHook()
    // One request each, as two real HTTP requests would have.
    const results = await Promise.allSettled([
      createSignature(await createLocalReq({}, payload), id, { petitionId }),
      createSignature(await createLocalReq({}, payload), id, { petitionId }),
    ])

    const failures = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason] : [],
    )
    expect(failures).toHaveLength(1)
    expect(failures[0]).toBeInstanceOf(ValidationError)
    // The shape the database refusal has, as opposed to the hook's `citizen`.
    expect(failures[0].data.errors[0].path).toBe('petition_id, citizen_id')
    expect(await signatureRows(id)).toBe(1)
    expect(await signatureCount()).toBe(before + 1)
  })

  it('answers signed and already-signed to two concurrent sign requests', async () => {
    const citizen = await newCitizen('endpoint')
    const before = await signatureCount()

    const sign = async () => {
      const request = await createLocalReq({}, payload)
      request.headers = await signedInHeaders(request, citizen.id)
      request.routeParams = { id: petitionId }
      request.json = async () => ({ lang: 'fr' })
      const response = await signPetition.handler(request)
      return { code: response.status, ...(await response.json()) }
    }

    bothPassTheHook()
    const answers = await Promise.all([sign(), sign()])

    expect(answers.sort((a, b) => a.status.localeCompare(b.status))).toEqual([
      { code: 200, status: 'already-signed' },
      { code: 200, status: 'signed' },
    ])
    expect(await signatureRows(citizen.id)).toBe(1)
    expect(await signatureCount()).toBe(before + 1)
  })

  it('a petition-signature magic link creates the citizen, the signature, and lands on the petition', async () => {
    const email = `signing-${run}-b@example.com`
    const before = await signatureCount()

    const { rawToken } = await createMagicLink(req, {
      email,
      pseudo: 'Camille',
      lang: 'fr',
      intent: {
        type: 'petition-signature',
        payload: {
          petitionId,
          city: 'Lyon',
          responses: [{ label: 'Code postal', value: '69001' }],
        },
      },
    })

    const result = await consumeMagicLink(req, rawToken)
    expect(result).not.toBeNull()
    expect(result!.account.email).toBe(email)
    expect(result!.account.emailVerified).toBe(true)
    // Built from the petition's own slugs, never from the verify request —
    // and carrying no « just signed » flag: the page derives that itself.
    expect(result!.redirectTo).toBe(`/fr/${orgSlug}/${petitionSlug}`)

    expect(await signatureCount()).toBe(before + 1)
    expect(await hasSigned(payload, petitionId, result!.account.id)).toBe(true)
  })

  it('replaying the same token does not sign twice', async () => {
    const email = `signing-${run}-c@example.com`

    const { rawToken } = await createMagicLink(req, {
      email,
      pseudo: 'Dominique',
      lang: 'fr',
      intent: { type: 'petition-signature', payload: { petitionId } },
    })

    await consumeMagicLink(req, rawToken)
    const after = await signatureCount()

    // The single-use claim is what stops one click counting twice — the
    // second call must perform no write at all, not just skip the session.
    expect(await consumeMagicLink(req, rawToken)).toBeNull()
    expect(await signatureCount()).toBe(after)
  })

  const signatureLink = async (suffix: string, petition = petitionId) => {
    const { rawToken } = await createMagicLink(req, {
      email: `signing-${run}-${suffix}@example.com`,
      pseudo: 'Alix',
      lang: 'fr',
      intent: { type: 'petition-signature', payload: { petitionId: petition } },
    })
    return rawToken
  }

  /** Every signature write fails with a validation error that is not a duplicate. */
  const refuseSignatures = () => {
    const create = payload.create.bind(payload)
    return vi.spyOn(payload, 'create').mockImplementation((async (
      args: Parameters<typeof create>[0],
    ) => {
      if (args.collection === 'petition-signatures') {
        throw new ValidationError({ errors: [{ path: 'city', message: 'Refused.' }] })
      }
      return create(args)
    }) as typeof payload.create)
  }

  /** Runs `run` with the shared petition in `status`, then reopens it. */
  const whileStatus = async (
    status: 'upcoming' | 'archived' | 'draft',
    run: () => Promise<void>,
  ) => {
    const set = (next: typeof status | 'active') =>
      payload.update({ collection: 'petitions', id: petitionId, data: { status: next } })
    await set(status)
    try {
      await run()
    } finally {
      await set('active')
    }
  }

  it('lands on the petition, without error, for a citizen who signed in between', async () => {
    const citizen = await newCitizen('twice')
    const rawToken = await signatureLink('twice')
    await createSignature(req, citizen.id, { petitionId })
    const before = await signatureCount()

    const result = await consumeMagicLink(req, rawToken)

    expect(result!.redirectTo).toBe(`/fr/${orgSlug}/${petitionSlug}`)
    expect(await signatureRows(citizen.id)).toBe(1)
    expect(await signatureCount()).toBe(before)
  })

  it('does not flag a closed petition for a citizen who had already signed it', async () => {
    const citizen = await newCitizen('signed-closed')
    const rawToken = await signatureLink('signed-closed')
    await createSignature(req, citizen.id, { petitionId })

    await whileStatus('archived', async () => {
      const result = await consumeMagicLink(req, rawToken)

      expect(result!.redirectTo).toBe(`/fr/${orgSlug}/${petitionSlug}`)
    })
  })

  it.each(['upcoming', 'archived', 'draft'] as const)(
    'writes nothing when the petition turned %s after the link was issued',
    async (status) => {
      const rawToken = await signatureLink(`closed-${status}`)
      const before = await signatureCount()

      await whileStatus(status, async () => {
        const result = await consumeMagicLink(req, rawToken)

        // A draft has no public page to land on.
        const page = status === 'draft' ? '/fr' : `/fr/${orgSlug}/${petitionSlug}`
        expect(result!.redirectTo).toBe(`${page}?magicLink=closed`)
        // The email was still proven.
        expect(result!.sessionToken).toBeTruthy()
        expect(await signatureRows(result!.account.id)).toBe(0)
        expect(await signatureCount()).toBe(before)
      })
    },
  )

  it('lands on the home page when the petition was deleted', async () => {
    const gone = await payload.create({
      collection: 'petitions',
      data: {
        organization: orgId,
        slug: `${petitionSlug}-gone`,
        status: 'active',
        title: 'Supprimée',
      },
    })
    const rawToken = await signatureLink('deleted', gone.id)
    await payload.delete({ collection: 'petitions', id: gone.id })

    const result = await consumeMagicLink(req, rawToken)

    expect(result!.redirectTo).toBe('/fr?magicLink=closed')
  })

  it('propagates any other validation error instead of redirecting to a thank-you', async () => {
    const rawToken = await signatureLink('refused')
    refuseSignatures()

    await expect(consumeMagicLink(req, rawToken)).rejects.toThrow(ValidationError)
  })

  it('does not answer already-signed to any other validation error', async () => {
    const citizen = await newCitizen('refused-endpoint')
    const request = await createLocalReq({}, payload)
    request.headers = await signedInHeaders(request, citizen.id)
    request.routeParams = { id: petitionId }
    request.json = async () => ({ lang: 'fr' })
    refuseSignatures()

    await expect(signPetition.handler(request)).rejects.toThrow(ValidationError)
  })

  it('a plain login link still lands on the locale home', async () => {
    const email = `signing-${run}-d@example.com`
    const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })

    const result = await consumeMagicLink(req, rawToken)
    expect(result!.redirectTo).toBe('/fr')
  })
})
