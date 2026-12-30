import { CampaignHeader } from '@/components/campaign/campaign-header'
import { InterpellationBody } from '@/components/interpellation/interpellation-body'
import { toStoredDate, type CampaignForm } from '@/lib/campaignForm'
import type { InterpellationDetail } from '@/lib/campaigns'
import type { Locale } from '@/lib/locale'
import { organizationColorCss } from '@/lib/organizationColor'
import { EMPTY_SUBMISSIONS } from '@/lib/submissions'

/** The public page, filled with what the form holds, saved or not. */
export function CampaignPreview({
  campaign,
  form,
  photoUrl,
  lang,
}: {
  campaign: InterpellationDetail
  form: CampaignForm
  photoUrl?: string
  lang: Locale
}) {
  const shown: InterpellationDetail = {
    ...campaign,
    title: form.title || 'Campagne sans nom',
    photoUrl,
    startDate: toStoredDate(form.startDate) ?? undefined,
    endDate: toStoredDate(form.endDate) ?? undefined,
    context: form.context,
    stakes: form.stakes,
    demand: form.demand,
    timeline: form.timeline.filter(({ label }) => label.trim()),
  }
  const css = organizationColorCss(campaign.organization.color)

  return (
    <div
      data-type="interpellation"
      // A link would leave the form.
      onClickCapture={(event) => {
        if ((event.target as Element).closest('a')) event.preventDefault()
      }}
    >
      {css && <style>{css}</style>}
      <CampaignHeader
        campaign={shown}
        lang={lang}
        signing={{ citizen: null, hasSigned: false }}
        mine={EMPTY_SUBMISSIONS}
      />
      <InterpellationBody
        campaign={shown}
        citizen={null}
        lang={lang}
        mine={EMPTY_SUBMISSIONS}
        preview
      />
    </div>
  )
}
