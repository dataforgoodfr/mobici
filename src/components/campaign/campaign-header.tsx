import { CalendarDays } from 'lucide-react'
import Link from 'next/link'

import { Display } from '@/components/brand/display'
import { OrganizationMark } from '@/components/brand/organization-mark'
import { Pill } from '@/components/brand/pill'
import { StatusBadge } from '@/components/brand/status-badge'
import { Sticker } from '@/components/brand/sticker'
import { InterpellationVisual } from '@/components/interpellation/interpellation-visual'
import { CounterCard } from '@/components/petition/counter-card'
import type { SigningState } from '@/components/petition/sign-modal'
import type { CampaignDetail } from '@/lib/campaigns'
import { formatDate } from '@/lib/format'
import type { Locale } from '@/lib/locale'
import type { CitizenSubmissions } from '@/lib/submissions'
import { cn } from '@/lib/utils'

/**
 * Header shared by both campaign types. The right column branches on type:
 * an interpellation gets its photo plus a floating stat card; a petition
 * gets the counter card instead — which is where the primary signing CTA
 * lives, hence `signing` being passed through to it.
 */
export function CampaignHeader({
  campaign,
  lang,
  signing,
  mine,
}: {
  campaign: CampaignDetail
  lang: Locale
  signing: SigningState
  mine: CitizenSubmissions
}) {
  const isPetition = campaign.type === 'petition'
  const dateRange = [campaign.startDate, campaign.endDate]
    .filter((date): date is string => Boolean(date))
    .map((date) => formatDate(date, lang))

  return (
    <section className="mx-auto max-w-[var(--container-max)] px-6 pt-5">
      <div className="mb-5 text-sm font-semibold text-gray">
        <Link href={`/${lang}`} className="hover:text-ink">
          Mobilisations
        </Link>{' '}
        /{' '}
        <Link href={`/${lang}/${campaign.organization.slug}`} className="hover:text-ink">
          {campaign.organization.name}
        </Link>
      </div>

      {/* Interpellation: `items-start`, not `stretch` — stretching the image
          column to match the text column's height (via `h-full` on an
          aspect-ratio box) hits a Chromium grid bug where fr-track widths and
          the row height are miscomputed once the text wraps to 3 lines, and
          the header overflows into the section below it. The image keeps its
          own aspect ratio instead. Petition: the counter card has no such
          bug, so it centers against the text column as the prototype does. */}
      <div
        className={cn(
          'grid',
          isPetition
            ? 'items-center gap-x-[var(--gap)] gap-y-8 min-[860px]:grid-cols-[var(--petition-columns)]'
            : 'items-start gap-8 min-[860px]:grid-cols-[1.4fr_1fr]',
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Sticker rotate={-3}>{isPetition ? 'Pétition' : 'Interpellation'}</Sticker>
            <StatusBadge status={campaign.status} />
            {dateRange.length > 0 && (
              <Pill tone="soft">
                <CalendarDays size={15} aria-hidden /> {dateRange.join(' → ')}
              </Pill>
            )}
          </div>
          <Display as="h1" className="text-h2">
            {campaign.title}
          </Display>
          {campaign.tagline && <p className="m-0 text-h3">{campaign.tagline}</p>}
          <div className="mt-2 flex flex-col items-start gap-1.5">
            <OrganizationMark organization={campaign.organization} className="h-15 max-w-60" />
            <span className="text-sm text-gray">porte cette campagne</span>
          </div>
        </div>

        {campaign.type === 'petition' ? (
          <CounterCard campaign={campaign} lang={lang} signing={signing} />
        ) : (
          <InterpellationVisual campaign={campaign} lang={lang} mine={mine} />
        )}
      </div>
    </section>
  )
}
