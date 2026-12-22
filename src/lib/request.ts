import type { PayloadRequest } from 'payload'

import { isLocale, type PUBLIC_LOCALES } from '@/lib/locale'

export const readLang = (value: unknown): (typeof PUBLIC_LOCALES)[number] =>
  typeof value === 'string' && isLocale(value) ? value : 'fr'

/**
 * The JSON body of a custom endpoint, `{}` if there is none or it is invalid.
 * Payload only fills `req.data` for its own built-in endpoints.
 */
export const readJsonBody = async (req: PayloadRequest): Promise<Record<string, unknown>> => {
  try {
    return (await req.json?.()) ?? {}
  } catch {
    return {}
  }
}
