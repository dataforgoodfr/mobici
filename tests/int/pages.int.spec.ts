import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPage, listFooterPages } from '@/lib/pages'
import config from '@/payload.config'

import { adminCookie, rest } from '../helpers/rest'

let payload: Payload
const run = Date.now()
const slug = (name: string) => `pages-${run}-${name}`

const createPage = (
  name: string,
  data: { status?: 'draft' | 'published'; showInFooter?: boolean } = {},
) =>
  payload.create({
    collection: 'pages',
    data: { title: name, slug: slug(name), status: 'published', showInFooter: true, ...data },
  })

/** Other pages may live in the test database: only look at this run's. */
const footerTitles = async () =>
  (await listFooterPages(payload, 'fr'))
    .filter((page) => page.slug.startsWith(`pages-${run}`))
    .map((page) => page.title)

describe('pages', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await createPage('first')
    await createPage('second')
    await createPage('third')
    await createPage('unlisted', { showInFooter: false })
    await createPage('draft', { status: 'draft' })
  })

  afterAll(async () => {
    await payload.delete({ collection: 'pages', where: { slug: { contains: `pages-${run}` } } })
    await payload.delete({ collection: 'admins', where: { email: { contains: `pages-${run}` } } })
  })

  it('serves a published page by slug, in the footer or not, but not a draft', async () => {
    const find = (name: string) => getPage(payload, { slug: slug(name), locale: 'fr' })

    expect((await find('first'))?.title).toBe('first')
    expect((await find('unlisted'))?.title).toBe('unlisted')
    expect(await find('draft')).toBeNull()
  })

  it('hides drafts from the public API', async () => {
    const { docs } = await payload.find({
      collection: 'pages',
      where: { slug: { contains: `pages-${run}` } },
      overrideAccess: false,
    })

    expect(docs.map((page) => page.title).sort()).toEqual(['first', 'second', 'third', 'unlisted'])
  })

  it('refuses two pages with the same slug', async () => {
    await expect(createPage('first')).rejects.toThrow(/slug/i)
  })

  it('lists the footer pages in the order dragged in the admin', async () => {
    expect(await footerTitles()).toEqual(['first', 'second', 'third'])

    const email = `pages-${run}@example.com`
    await payload.create({ collection: 'admins', data: { email, password: `pw-${run}` } })
    const first = await getPage(payload, { slug: slug('first'), locale: 'fr' })
    const third = await getPage(payload, { slug: slug('third'), locale: 'fr' })

    // What the admin list sends when a row is dropped.
    const response = await rest(
      'POST',
      '/reorder',
      new Headers({ Cookie: await adminCookie(email, `pw-${run}`) }),
      {
        collectionSlug: 'pages',
        docsToMove: [third!.id],
        newKeyWillBe: 'less',
        orderableFieldName: '_order',
        target: { id: first!.id, key: first!._order },
      },
    )

    expect(response.status).toBe(200)
    expect(await footerTitles()).toEqual(['third', 'first', 'second'])
  })
})
