import type { ReactNode } from 'react'

import type { Locale } from '@/lib/locale'
import { organizationColorCss } from '@/lib/organizationColor'

import { loadOrganization } from './load-organization'

/** Applies the organization's colour to its page and to its campaigns' pages. */
export default async function OrganizationLayout({
  children,
  params,
}: {
  children: ReactNode
  // `string`, not `Locale`: Next types a layout's params from the route alone.
  params: Promise<{ lang: string; organization: string }>
}) {
  const { lang, organization: slug } = await params
  const organization = await loadOrganization(slug, lang as Locale)
  const css = organizationColorCss(organization?.color)

  return (
    <>
      {/* On `:root`, not a wrapping div: modals are portaled to the body, and
          aliases such as `--primary` are resolved on the root. No `href` or
          `precedence`: React would then keep the style after leaving the page. */}
      {css && <style>{css}</style>}
      {children}
    </>
  )
}
