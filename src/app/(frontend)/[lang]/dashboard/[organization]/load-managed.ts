import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { getDashboardAccess } from '@/lib/auth/dashboard'
import { dashboardPath, loginPath } from '@/lib/auth/loginPaths'
import { isLocale } from '@/lib/locale'
import config from '@payload-config'

/** The organization of a dashboard page, once sure that the visitor may act for it. */
export const loadManaged = async (params: Promise<{ lang: string; organization: string }>) => {
  const { lang, organization: slug } = await params
  if (!isLocale(lang)) notFound()

  const payload = await getPayload({ config })
  const access = await getDashboardAccess(payload, await headers())
  if (!access) redirect(loginPath(dashboardPath(lang)))

  const organization = access.organizations.find((candidate) => candidate.slug === slug)
  if (!organization) notFound()
  return { payload, lang, organization }
}
