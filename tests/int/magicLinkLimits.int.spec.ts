import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { requestMagicLink } from '@/endpoints/auth/magicLink'
import config from '@/payload.config'

let payload: Payload
let localReq: PayloadRequest

/** Unique per run so repeated runs never collide on emails. */
const run = Date.now()
const address = (name: string) => `magic-limits-${run}-${name}@example.com`

const request = async (email: string) => {
  const response = await requestMagicLink.handler({
    ...localReq,
    json: async () => ({ email, pseudo: 'Sacha', lang: 'fr' }),
  } as PayloadRequest)
  return {
    status: response.status,
    retryAfter: response.headers.get('Retry-After'),
    body: await response.json(),
  }
}

const rows = async (email: string) =>
  (await payload.find({ collection: 'magic-links', where: { email: { equals: email } } })).docs

const backdate = (email: string, ms: number) =>
  payload.db.updateMany({
    collection: 'magic-links',
    where: { email: { equals: email } },
    data: { createdAt: new Date(Date.now() - ms).toISOString() },
  })

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  localReq = await createLocalReq({}, payload)
})

afterAll(async () => {
  await payload.delete({
    collection: 'magic-links',
    where: { email: { contains: `magic-limits-${run}` } },
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('magic link throttle', () => {
  it('refuses a second link within the window: no row, no email', async () => {
    const email = address('repeat')
    const sendEmail = vi.spyOn(payload, 'sendEmail')

    expect((await request(email)).status).toBe(200)
    // Spelled differently: the throttle is per address, not per string.
    const second = await request(` ${email.toUpperCase()} `)

    expect(second).toEqual({
      status: 429,
      retryAfter: '60',
      body: { error: "Un lien vient d'être envoyé, réessaie dans une minute." },
    })
    expect(await rows(email)).toHaveLength(1)
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it('does not throttle a retry after a failed send', async () => {
    const email = address('smtp-down')
    // An earlier link, still valid: the failure must not take it down too.
    await request(email)
    await backdate(email, 61_000)
    vi.spyOn(payload, 'sendEmail').mockRejectedValueOnce(new Error('SMTP down'))

    await expect(request(email)).rejects.toThrow('SMTP down')
    expect(await rows(email)).toHaveLength(1)
    expect((await request(email)).status).toBe(200)
    expect(await rows(email)).toHaveLength(2)
  })

  it('reports the send error, not a failure of the cleanup that follows it', async () => {
    const email = address('double-fault')
    vi.spyOn(payload, 'sendEmail').mockRejectedValueOnce(new Error('SMTP down'))
    vi.spyOn(payload.db, 'deleteMany').mockRejectedValueOnce(new Error('DB down'))

    await expect(request(email)).rejects.toThrow('SMTP down')
  })

  it('accepts a new request once the window has passed', async () => {
    const email = address('later')
    await request(email)
    await backdate(email, 61_000)

    expect((await request(email)).status).toBe(200)
    expect(await rows(email)).toHaveLength(2)
  })

  it('does not throttle different emails against each other', async () => {
    expect((await request(address('first'))).status).toBe(200)
    expect((await request(address('other'))).status).toBe(200)
  })
})

describe('expired magic link cleanup', () => {
  it('deletes links expired for more than a day, and only those', async () => {
    const hour = 60 * 60 * 1000
    const expiringIn = { old: -25 * hour, recent: -23 * hour, live: hour }
    for (const [name, offset] of Object.entries(expiringIn)) {
      await payload.create({
        collection: 'magic-links',
        data: {
          email: address(name),
          tokenHash: address(name),
          expiresAt: new Date(Date.now() + offset).toISOString(),
          intent: { type: 'login' },
        },
      })
    }

    const task = payload.config.jobs.tasks!.find((t) => t.slug === 'delete-expired-magic-links')!
    // `autoRun` is what makes the server pick the schedule's queue up at all.
    expect(payload.config.jobs.autoRun).toContainEqual(
      expect.objectContaining({ queue: task.schedule![0].queue }),
    )
    await payload.jobs.queue({ task: 'delete-expired-magic-links', input: {} })
    await payload.jobs.run()

    expect(await rows(address('old'))).toHaveLength(0)
    expect(await rows(address('recent'))).toHaveLength(1)
    expect(await rows(address('live'))).toHaveLength(1)
  })

  it('schedules again after a run that never finished', async () => {
    const jobs = {
      collection: 'payload-jobs' as const,
      where: { taskSlug: { equals: 'delete-expired-magic-links' } },
    }
    await payload.db.deleteMany(jobs)
    await payload.jobs.handleSchedules()
    // What a process killed mid-run leaves behind.
    await payload.db.updateMany({
      ...jobs,
      data: { processing: true, updatedAt: new Date(Date.now() - 25 * 3600_000).toISOString() },
    })

    await payload.jobs.handleSchedules()

    const { docs } = await payload.find(jobs)
    expect(docs.map((job) => job.processing)).toEqual([false])
    await payload.db.deleteMany(jobs)
  })
})
