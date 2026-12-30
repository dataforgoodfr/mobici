import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { CampaignEditor } from '@/components/dashboard/campaign-editor'
import { toCampaignForm } from '@/lib/campaignForm'
import { getManagedInterpellation, toInterpellationDetail } from '@/lib/campaigns'

import { loadManaged } from '../../load-managed'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Modifier la campagne', robots: { index: false } }

export default async function EditInterpellationPage({
  params,
}: {
  params: Promise<{ lang: string; organization: string; id: string }>
}) {
  const { payload, lang, organization } = await loadManaged(params)
  // Only the organization of the address: its name is in the breadcrumb.
  const doc = await getManagedInterpellation(payload, [organization], (await params).id)
  if (!doc) notFound()

  return (
    <main className="pb-[var(--section-y)]">
      <CampaignEditor
        campaign={await toInterpellationDetail(payload, doc, lang)}
        organizationId={organization.id}
        initialForm={toCampaignForm(doc)}
        lang={lang}
      />
    </main>
  )
}
