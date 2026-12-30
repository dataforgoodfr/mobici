import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { Display } from '@/components/brand/display'
import { RichText } from '@/components/brand/rich-text'
import type { Locale } from '@/lib/locale'
import { getPage } from '@/lib/pages'
import config from '@payload-config'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ lang: Locale; slug: string }> }

// Shared by the page and `generateMetadata`, for one query per request.
const loadPage = cache(async (slug: string, locale: Locale) =>
  getPage(await getPayload({ config }), { slug, locale }),
)

export default async function EditablePage({ params }: Props) {
  const { lang, slug } = await params
  const page = await loadPage(slug, lang)
  if (!page) notFound()

  return (
    <main className="mx-auto max-w-[720px] px-6 pt-[var(--section-y)]">
      <Display as="h1" className="wrap-anywhere">
        {page.title}
      </Display>
      <RichText data={page.text} className="mt-8 wrap-anywhere" />
    </main>
  )
}

export async function generateMetadata({ params }: Props) {
  const { lang, slug } = await params
  const page = await loadPage(slug, lang)
  if (!page) return {}

  return { title: page.title }
}
