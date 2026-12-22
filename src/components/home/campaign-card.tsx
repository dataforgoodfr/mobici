import Link from 'next/link'

import { Card } from '@/components/brand/card'
import { OrganizationMark } from '@/components/brand/organization-mark'
import { Sticker } from '@/components/brand/sticker'
import { StatusBadge } from '@/components/brand/status-badge'
import { Button } from '@/components/ui/button'
import { Progress, ProgressIndicator, ProgressTrack } from '@/components/ui/progress'
import { campaignPath, type CampaignSummary } from '@/lib/campaigns'
import { formatCount } from '@/lib/format'
import type { Locale } from '@/lib/locale'

export function CampaignCard({ campaign, lang }: { campaign: CampaignSummary; lang: Locale }) {
  const isPetition = campaign.type === 'petition'

  return (
    <Link href={campaignPath(lang, campaign.organization.slug, campaign.slug)} className="block">
      <Card hover data-type={campaign.type} className="flex h-full flex-col">
        <div className="flex flex-1 flex-col gap-1.5 p-[var(--pad)] pt-3">
          <Sticker rotate={-3} className="-ml-1.5 self-start">
            {isPetition ? 'Pétition' : 'Interpellation'}
          </Sticker>
          <div className="mt-3 flex min-h-12.5 items-center justify-between gap-2.5">
            <OrganizationMark organization={campaign.organization} className="h-8 max-w-40" />
            <StatusBadge status={campaign.status} />
          </div>
          <h3 className="text-h4 font-extrabold text-ink uppercase [text-wrap:pretty]">
            {campaign.title}
          </h3>
          {campaign.tagline && <p className="m-0 flex-1 text-sm text-gray">{campaign.tagline}</p>}
          <div className="mt-1 flex items-end justify-between gap-3">
            <div>
              <div className="text-3xl leading-none font-extrabold text-accent">
                {formatCount(campaign.count, lang)}
              </div>
              <div className="text-xs leading-normal font-bold">
                {isPetition ? 'signatures' : 'interpellations'}
              </div>
            </div>
            <Button size="sm">{isPetition ? 'Signer' : 'Interpeller'} →</Button>
          </div>
          {isPetition && campaign.nextTier && (
            <div className="mt-1.5">
              <Progress value={Math.min(100, (campaign.count / campaign.nextTier.threshold) * 100)}>
                <ProgressTrack>
                  <ProgressIndicator />
                </ProgressTrack>
              </Progress>
              <div className="mt-1 text-xs font-bold">
                Prochain palier : {formatCount(campaign.nextTier.threshold, lang)} —{' '}
                {campaign.nextTier.label}
              </div>
            </div>
          )}
        </div>
      </Card>
    </Link>
  )
}
