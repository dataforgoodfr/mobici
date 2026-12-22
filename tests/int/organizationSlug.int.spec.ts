import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'

let payload: Payload
const run = Date.now()

describe('reserved organization slugs', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'organizations',
      where: { name: { contains: `reserved-${run}` } },
    })
  })

  it.each(['dashboard', 'Dashboard', 'connexion'])('rejects "%s"', async (slug) => {
    await expect(
      payload.create({
        collection: 'organizations',
        data: { name: `reserved-${run}`, slug },
      }),
    ).rejects.toThrow(/invalid|valid|reserved/i)
  })

  it('rejects a name that slugifies to nothing', async () => {
    await expect(
      payload.create({ collection: 'organizations', data: { name: '!!!', slug: '' } }),
    ).rejects.toThrow(/slug/i)
  })

  it('accepts a normal name', async () => {
    const organization = await payload.create({
      collection: 'organizations',
      data: { name: `reserved-${run} ok`, slug: '' },
    })
    expect(organization.slug).toBe(`reserved-${run}-ok`)
  })
})
