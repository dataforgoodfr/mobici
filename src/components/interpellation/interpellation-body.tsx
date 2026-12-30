import type { ReactNode } from 'react'

import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { RichText } from '@/components/brand/rich-text'
import { Timeline } from '@/components/interpellation/timeline'
import { TargetList } from '@/components/interpellation/target-list'
import type { CampaignDetail } from '@/lib/campaigns'
import type { AccountIdentity } from '@/lib/auth/account'
import type { Locale } from '@/lib/locale'
import type { CitizenSubmissions } from '@/lib/submissions'
import { cn } from '@/lib/utils'

/**
 * The interpellation-only part of the campaign page: timeline, texts,
 * target list. Kept out of `page.tsx` so the route stays a thin data-fetch +
 * branch, the same shape `PetitionBody` takes.
 */
export function InterpellationBody({
  campaign,
  citizen,
  lang,
  mine,
  preview = false,
}: {
  campaign: Extract<CampaignDetail, { type: 'interpellation' }>
  citizen: AccountIdentity | null
  lang: Locale
  mine: CitizenSubmissions
  /** In the dashboard: shows the officials without letting anyone act. */
  preview?: boolean
}) {
  const hasReasons = Boolean(campaign.context || campaign.stakes)

  return (
    <>
      <Timeline steps={campaign.timeline} />

      {(hasReasons || campaign.demand) && (
        <section className="mx-auto grid max-w-[var(--container-max)] gap-[var(--gap)] px-6 pt-6.5 sm:grid-cols-2">
          {hasReasons && (
            <div className="grid content-start gap-[var(--gap)]">
              {campaign.context && (
                <TextCard title="Le contexte">
                  <RichText data={campaign.context} className="text-gray" />
                </TextCard>
              )}
              {campaign.stakes && (
                <TextCard title="Les enjeux">
                  <RichText data={campaign.stakes} className="text-gray" />
                </TextCard>
              )}
            </div>
          )}
          {campaign.demand && (
            <TextCard title="Ce qu'on demande" className="self-start bg-soft">
              <RichText data={campaign.demand} />
            </TextCard>
          )}
        </section>
      )}

      {campaign.targets.length > 0 && (
        <TargetList
          targets={campaign.targets}
          citizen={citizen}
          lang={lang}
          mine={mine}
          preview={preview}
        />
      )}
    </>
  )
}

function TextCard({
  title,
  className,
  children,
}: {
  title: string
  className?: string
  children: ReactNode
}) {
  return (
    <Card className={cn('min-w-0 p-[var(--pad)] wrap-anywhere', className)}>
      <Display as="h3" className="mb-2.5 text-2xl">
        {title}
      </Display>
      {children}
    </Card>
  )
}
