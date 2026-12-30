import type { Payload } from 'payload'

import type { Locale } from '@/lib/locale'

// The Local API skips the collection's access rule, so both reads filter drafts by hand.

export const getPage = async (
  payload: Payload,
  { slug, locale }: { slug: string; locale: Locale },
) => {
  const { docs } = await payload.find({
    collection: 'pages',
    where: { slug: { equals: slug }, status: { not_equals: 'draft' } },
    limit: 1,
    locale,
  })

  return docs[0] ?? null
}

export const listFooterPages = async (payload: Payload, locale: Locale) => {
  const { docs } = await payload.find({
    collection: 'pages',
    where: { showInFooter: { equals: true }, status: { not_equals: 'draft' } },
    select: { title: true, slug: true },
    sort: '_order',
    pagination: false,
    locale,
  })

  return docs
}
