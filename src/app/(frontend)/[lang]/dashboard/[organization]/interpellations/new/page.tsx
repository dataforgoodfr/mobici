import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { CampaignEditor } from '@/components/dashboard/campaign-editor'
import { EMPTY_CAMPAIGN_FORM } from '@/lib/campaignForm'
import { getOrganization } from '@/lib/organizations'

import { loadManaged } from '../../load-managed'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: "Nouvelle campagne d'interpellation",
  robots: { index: false },
}

export default async function NewInterpellationPage({
  params,
}: {
  params: Promise<{ lang: string; organization: string }>
}) {
  const { payload, lang, organization } = await loadManaged(params)
  const summary = await getOrganization(payload, { slug: organization.slug, locale: lang })
  if (!summary) notFound()

  return (
    <main className="pb-[var(--section-y)]">
      <CampaignEditor
        campaign={{
          type: 'interpellation',
          id: 0,
          slug: '',
          status: 'draft',
          title: '',
          organization: summary,
          count: 0,
          timeline: [],
          targets: [],
        }}
        organizationId={organization.id}
        initialForm={EMPTY_CAMPAIGN_FORM}
        lang={lang}
      />
    </main>
  )
}
