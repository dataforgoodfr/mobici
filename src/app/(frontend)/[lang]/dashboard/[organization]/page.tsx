import type { Metadata } from 'next'
import Link from 'next/link'

import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { StatusBadge } from '@/components/brand/status-badge'
import { DeleteDraftButton } from '@/components/dashboard/delete-draft-button'
import { buttonVariants } from '@/components/ui/button'
import { dashboardPath } from '@/lib/auth/loginPaths'
import { campaignPath, listManagedInterpellations } from '@/lib/campaigns'
import { formatCount } from '@/lib/format'

import { loadManaged } from './load-managed'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Mes mobilisations', robots: { index: false } }

export default async function OrganizationDashboardPage({
  params,
}: {
  params: Promise<{ lang: string; organization: string }>
}) {
  const { payload, lang, organization } = await loadManaged(params)
  const campaigns = await listManagedInterpellations(payload, organization.id, lang)
  const base = `${dashboardPath(lang, organization.slug)}/interpellations`

  return (
    <main className="mx-auto max-w-[var(--container-max)] px-6 py-10">
      <nav aria-label="Fil d'Ariane" className="mb-4 text-sm font-semibold text-gray">
        <Link href={dashboardPath(lang)} className="hover:text-ink">
          Tableau de bord
        </Link>{' '}
        / {organization.name}
      </nav>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <Display as="h1" className="text-h2">
          Mes mobilisations
        </Display>
        <Link href={`${base}/new`} className={buttonVariants({ className: 'text-white!' })}>
          Créer une campagne
        </Link>
      </div>

      {campaigns.length === 0 ? (
        <p className="py-16 text-center font-semibold text-gray">
          Vous n&apos;avez pas encore de campagne d&apos;interpellation.
        </p>
      ) : (
        <ul aria-label="Mes mobilisations" className="m-0 flex list-none flex-col gap-4 p-0">
          {campaigns.map(({ id, title, slug, status, count }) => (
            <li key={id}>
              <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
                <div className="min-w-60 flex-1">
                  <h2 className="m-0 mb-1 text-h4 font-extrabold wrap-anywhere">{title}</h2>
                  <div className="flex flex-wrap gap-x-4 text-sm font-semibold text-gray">
                    <StatusBadge status={status} />
                    {formatCount(count, lang)} interpellation{count > 1 && 's'}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {status === 'draft' ? (
                    <DeleteDraftButton id={id} title={title} />
                  ) : (
                    <Link
                      href={campaignPath(lang, organization.slug, slug)}
                      aria-label={`Voir la page de ${title}`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      Voir la page
                    </Link>
                  )}
                  <Link
                    href={`${base}/${id}`}
                    aria-label={`Modifier ${title}`}
                    className={buttonVariants({ size: 'sm', className: 'text-white!' })}
                  >
                    Modifier
                  </Link>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
