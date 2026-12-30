import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { Admin } from '@/payload-types'

let payload: Payload
let admin: Admin & { collection: 'admins' }

/** Unique per run so repeated runs never collide on emails or filenames. */
const run = Date.now()

/** A 1×1 transparent PNG — the smallest valid upload. */
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const pngFile = (name: string) => ({ data: png, mimetype: 'image/png', name, size: png.length })

describe('access control', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    admin = {
      ...(await payload.create({
        collection: 'admins',
        data: { email: `access-${run}-admin@example.com`, password: `pw-${run}` },
      })),
      collection: 'admins',
    }
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'media',
      where: { filename: { contains: `access-${run}` } },
    })
    await payload.delete({ collection: 'admins', where: { email: { contains: `access-${run}` } } })
  })

  // Payload writes its default rule into the config at boot, so check behaviour, not missing keys.
  it('no collection grants a signed-in non-admin unrestricted writes', async () => {
    // No such user exists today; one would, the day a second auth collection is added.
    const req = { user: { id: 1, collection: 'other' }, payload } as unknown as PayloadRequest
    const open: string[] = []
    for (const collection of payload.config.collections) {
      if (collection.slug.startsWith('payload-')) continue
      for (const op of ['create', 'update', 'delete'] as const) {
        if ((await collection.access[op]({ req })) === true) open.push(`${collection.slug}.${op}`)
      }
    }
    expect(open).toEqual([])
  })

  // Payload's own jobs collection, global and endpoints default to « any signed-in user ».
  it('no signed-in user can read, write or run the scheduled jobs', async () => {
    const req = { user: { id: 1, collection: 'admins' }, payload } as unknown as PayloadRequest
    const jobs = payload.config.collections.find((c) => c.slug === 'payload-jobs')!
    const stats = payload.config.globals.find((g) => g.slug === 'payload-jobs-stats')!
    const rules = [
      ...(['read', 'create', 'update', 'delete'] as const).map((op) => jobs.access[op]),
      stats.access.read,
      stats.access.update,
      ...Object.values(payload.config.jobs.access!),
    ]
    for (const rule of rules) expect(await rule!({ req })).toBe(false)
    expect(rules).toHaveLength(9)
  })

  describe('admins', () => {
    it('the public cannot create an admin account', async () => {
      await expect(
        payload.create({
          collection: 'admins',
          data: { email: `access-${run}-evil@example.com`, password: 'pwned' },
          overrideAccess: false,
        }),
      ).rejects.toThrow(/not allowed/i)
    })

    it('the public cannot list, update or delete admins', async () => {
      await expect(payload.find({ collection: 'admins', overrideAccess: false })).rejects.toThrow(
        /not allowed/i,
      )
      await expect(
        payload.update({
          collection: 'admins',
          id: admin.id,
          data: { email: `access-${run}-hijacked@example.com` },
          overrideAccess: false,
        }),
      ).rejects.toThrow(/not allowed/i)
      await expect(
        payload.delete({
          collection: 'admins',
          id: admin.id,
          overrideAccess: false,
        }),
      ).rejects.toThrow(/not allowed/i)
    })

    it('an admin can still create an admin account', async () => {
      const created = await payload.create({
        collection: 'admins',
        data: { email: `access-${run}-second@example.com`, password: `pw-${run}` },
        user: admin,
        overrideAccess: false,
      })
      expect(created.email).toBe(`access-${run}-second@example.com`)
    })
  })

  describe('media', () => {
    it('the public cannot upload, edit or delete media; anyone can read it', async () => {
      const logo = await payload.create({
        collection: 'media',
        data: { alt: 'Org logo' },
        file: pngFile(`access-${run}-logo.png`),
        user: admin,
        overrideAccess: false,
      })

      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'x' },
          file: pngFile(`access-${run}-public.png`),
          overrideAccess: false,
        }),
      ).rejects.toThrow(/not allowed/i)
      await expect(
        payload.update({
          collection: 'media',
          id: logo.id,
          data: { alt: 'defaced' },
          overrideAccess: false,
        }),
      ).rejects.toThrow(/not allowed/i)
      await expect(
        payload.delete({ collection: 'media', id: logo.id, overrideAccess: false }),
      ).rejects.toThrow(/not allowed/i)

      const read = await payload.findByID({
        collection: 'media',
        id: logo.id,
        overrideAccess: false,
      })
      expect(read.alt).toBe('Org logo')
    })
  })
})
