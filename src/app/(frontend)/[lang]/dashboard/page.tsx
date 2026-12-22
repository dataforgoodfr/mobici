import type { Metadata } from 'next'
import { headers } from 'next/headers'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { getAuthConfig } from '@/lib/auth/config'
import { getDashboardAccess } from '@/lib/auth/dashboard'
import { dashboardPath, loginPath, oidcLoginPath } from '@/lib/auth/loginPaths'
import { isLocale } from '@/lib/locale'
import config from '@payload-config'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Tableau de bord', robots: { index: false } }

export default async function DashboardPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()

  const payload = await getPayload({ config })
  const access = await getDashboardAccess(payload, await headers())
  if (!access) {
    const here = dashboardPath(lang)
    // With a single way in, there is nothing to choose: go straight to the provider.
    redirect(getAuthConfig().dashboardRequiresOidc ? oidcLoginPath(here) : loginPath(here))
  }
  const { account, organizations } = access

  return (
    <main className="mx-auto max-w-[var(--container-max)] px-6 py-[var(--section-y)]">
      <Card className="flex flex-col items-start gap-5 p-8">
        <Display as="h1" className="text-[2.5rem]">
          Tableau de bord
        </Display>
        <p className="font-semibold">
          Connecté·e en tant que {account.pseudo} ({account.email})
        </p>
        {organizations.length > 0 ? (
          <div>
            <h2 id="organizations" className="m-0 text-base font-semibold">
              Tes organisations
            </h2>
            <ul aria-labelledby="organizations" className="mt-2 mb-0 list-disc pl-6">
              {organizations.map(({ id, name, slug }) => (
                <li key={id}>
                  <Link href={`/${lang}/${slug}`} className="hover:underline">
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p>Ton compte n&apos;est rattaché à aucune organisation pour le moment.</p>
        )}
      </Card>
    </main>
  )
}
