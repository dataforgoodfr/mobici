import type { Endpoint } from 'payload'
import { APIError } from 'payload'

import { findAreas } from '@/lib/areas'

/**
 * « Autour de moi » : which areas contain a point. lat/lon are never logged —
 * the mockup promises that no address data is kept.
 */
export const areasLookup: Endpoint = {
  path: '/areas/lookup',
  method: 'get',
  handler: async (req) => {
    const { searchParams } = new URL(req.url ?? '', 'http://localhost')
    const coord = (name: string, max: number) => {
      const raw = searchParams.get(name)
      const value = raw?.trim() ? Number(raw) : NaN
      if (!Number.isFinite(value) || Math.abs(value) > max) {
        throw new APIError(`Invalid ${name}`, 400)
      }
      return value
    }

    const areas = await findAreas(coord('lat', 90), coord('lon', 180))

    return Response.json({ areas }, { headers: { 'Cache-Control': 'public, max-age=86400' } })
  },
}
