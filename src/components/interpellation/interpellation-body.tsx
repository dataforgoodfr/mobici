import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { RichText } from '@/components/brand/rich-text'
import { Timeline } from '@/components/interpellation/timeline'
import { TargetList } from '@/components/interpellation/target-list'
import type { CampaignDetail } from '@/lib/campaigns'
import type { AccountIdentity } from '@/lib/auth/account'
import type { Locale } from '@/lib/locale'
import type { CitizenSubmissions } from '@/lib/submissions'

/**
 * The interpellation-only part of the campaign page: timeline, contexte/demande,
 * target list. Kept out of `page.tsx` so the route stays a thin data-fetch +
 * branch, the same shape `PetitionBody` takes.
 */
export function InterpellationBody({
  campaign,
  citizen,
  lang,
  mine,
}: {
  campaign: Extract<CampaignDetail, { type: 'interpellation' }>
  citizen: AccountIdentity | null
  lang: Locale
  mine: CitizenSubmissions
}) {
  return (
    <>
      <Timeline steps={campaign.timeline} />

      {(campaign.context || campaign.demand) && (
        <section className="mx-auto grid max-w-[var(--container-max)] gap-[var(--gap)] px-6 pt-6.5 sm:grid-cols-2">
          <Card className="p-[var(--pad)]">
            <Display as="h3" className="mb-2.5 text-2xl">
              Le contexte
            </Display>
            <RichText data={campaign.context} className="text-gray" />
          </Card>
          <Card className="self-start bg-soft p-[var(--pad)]">
            <Display as="h3" className="mb-2.5 text-2xl">
              Ce qu&apos;on demande
            </Display>
            <RichText data={campaign.demand} />
          </Card>
        </section>
      )}

      <TargetList targets={campaign.targets} citizen={citizen} lang={lang} mine={mine} />
    </>
  )
}
