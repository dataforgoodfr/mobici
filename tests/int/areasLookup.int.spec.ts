import type { PayloadRequest, TextField } from 'payload'
import { describe, expect, it } from 'vitest'

import { CampaignTargets } from '@/collections/CampaignTargets'
import { areasLookup } from '@/endpoints/areasLookup'
import { inside } from '@/lib/areas'

const lookup = (query: string) =>
  areasLookup.handler({ url: `http://localhost/api/areas/lookup?${query}` } as PayloadRequest)

describe('GET /api/areas/lookup', () => {
  it('returns the circonscription containing the point, with a normalised code', async () => {
    const res = await lookup('lat=45.1885&lon=5.7245') // Grenoble
    const { areas } = await res.json()

    expect(areas).toHaveLength(1)
    expect(areas[0].code).toMatch(/^fr-circo:38-0\d$/)
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=86400')
  })

  it.each([
    ['Ajaccio, letters kept', 'lat=41.9192&lon=8.7386', /^fr-circo:2A-0\d$/],
    ['Bourg-en-Bresse, padded to two digits', 'lat=46.2052&lon=5.2258', /^fr-circo:01-01$/],
    ['Pointe-à-Pitre, three digits', 'lat=16.2411&lon=-61.5333', /^fr-circo:971-01$/],
    ['Saint-Martin, department 977', 'lat=18.0679&lon=-63.0825', /^fr-circo:977-01$/],
    ['Saint-Barthélemy, department 977', 'lat=17.9&lon=-62.83', /^fr-circo:977-01$/],
  ])('codes %s', async (_, query, code) => {
    const { areas } = await (await lookup(query)).json()
    expect(areas[0].code).toMatch(code)
  })

  it('answers 200 with no area at sea', async () => {
    const res = await lookup('lat=45&lon=-20')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ areas: [] })
  })

  it.each(['', 'lat=45', 'lat=&lon=5', 'lat=abc&lon=5', 'lat=91&lon=5', 'lat=45&lon=181'])(
    'rejects invalid parameters (%s)',
    async (query) => {
      await expect(lookup(query)).rejects.toMatchObject({ status: 400 })
    },
  )
})

describe('campaign-targets.area validation', () => {
  const field = CampaignTargets.fields.find((f) => 'name' in f && f.name === 'area') as TextField
  const validate = field.validate as (value: string) => Promise<true | string>

  it.each(['', 'fr-circo:01-01', 'fr-circo:2A-01', 'fr-circo:971-01', 'fr-circo:977-01'])(
    'accepts « %s »',
    async (value) => {
      expect(await validate(value)).toBe(true)
    },
  )

  it.each([
    'fr-circo:1-01',
    'fr-circo:38-1',
    'fr-circo:2a-01',
    'fr-circo:38',
    'fr-circ:38-01',
    'fr-circo:38-99',
    'fr-circo:977978-01',
  ])('refuses « %s », which no lookup returns', async (value) => {
    expect(await validate(value)).toMatch(/^Unknown area/)
  })
})

describe('inside', () => {
  const square = (min: number, max: number) => [
    [min, min],
    [max, min],
    [max, max],
    [min, max],
    [min, min],
  ]
  const donut = [square(0, 10), square(4, 6)]

  it('counts the ring but not the hole', () => {
    expect(inside(donut, 2, 2)).toBe(true)
    expect(inside(donut, 5, 5)).toBe(false)
    expect(inside(donut, 20, 5)).toBe(false)
  })
})
