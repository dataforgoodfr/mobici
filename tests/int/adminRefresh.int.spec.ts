import { REST_POST } from '@payloadcms/next/routes'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createCitizenSession } from '@/lib/citizenSession'
import config from '@/payload.config'

let payload: Payload

const run = Date.now()
const admin = { email: `admin-refresh-${run}@example.com`, password: 'test-password' }
let citizenId: number

/** The real `/api/admins/refresh-token` route, as Next mounts it, so status and headers are what a browser gets. */
const refresh = (cookie: string) =>
  REST_POST(config)(
    new Request('http://localhost:3000/api/admins/refresh-token', {
      method: 'POST',
      headers: { Cookie: cookie },
    }),
    { params: Promise.resolve({ slug: ['admins', 'refresh-token'] }) },
  )

describe('/api/admins/refresh-token', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({ collection: 'admins', data: admin })
    citizenId = (
      await payload.create({
        collection: 'citizens',
        data: { email: `citizen-refresh-${run}@example.com`, pseudo: 'Sacha' },
      })
    ).id
  })

  afterAll(async () => {
    await payload.delete({ collection: 'admins', where: { email: { equals: admin.email } } })
    await payload.delete({ collection: 'citizens', where: { id: { equals: citizenId } } })
  })

  it('refuses a citizen session with a 403 and sets no cookie', async () => {
    const setCookie = await createCitizenSession(await createLocalReq({}, payload), citizenId)

    const res = await refresh(setCookie.split(';')[0])

    expect(res.status).toBe(403)
    expect(res.headers.get('Set-Cookie')).toBeNull()
  })

  it('still refreshes an admin session', async () => {
    const { token } = await payload.login({ collection: 'admins', data: admin })

    const res = await refresh(`payload-token=${token}`)

    expect(res.status).toBe(200)
    expect(res.headers.get('Set-Cookie')).toContain('payload-token=')
  })
})
