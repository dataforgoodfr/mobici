import { getPayload } from 'payload'
import { cache } from 'react'

import type { Locale } from '@/lib/locale'
import { getOrganization } from '@/lib/organizations'
import config from '@payload-config'

// The layout, the page and `generateMetadata` all need the organization;
// `cache()` dedupes them into one Payload query per request.
export const loadOrganization = cache(async (slug: string, lang: Locale) => {
  const payload = await getPayload({ config })
  return getOrganization(payload, { slug, locale: lang })
})
