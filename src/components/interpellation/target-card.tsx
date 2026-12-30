import { Card } from '@/components/brand/card'
import { channelLabel, ChannelIcon } from '@/components/brand/channel-icon'
import { Pill } from '@/components/brand/pill'
import { InterpellerModal } from '@/components/interpellation/interpeller-modal'
import { Button } from '@/components/ui/button'
import type { AccountIdentity } from '@/lib/auth/account'
import { formatCount, formatDate } from '@/lib/format'
import type { Locale } from '@/lib/locale'
import type { ResolvedTarget } from '@/lib/resolveTarget'
import type { CitizenSubmissions } from '@/lib/submissions'

const doneLabel = ({ count, lastAt }: { count: number; lastAt: string }, lang: Locale) => {
  const when = formatDate(lastAt, lang)
  return count > 1
    ? `Tu l'as interpellé·e ${count} fois, la dernière le ${when}`
    : `Tu l'as interpellé·e le ${when}`
}

export function TargetCard({
  target,
  citizen,
  lang,
  mine,
  preview,
}: {
  target: ResolvedTarget
  citizen: AccountIdentity | null
  lang: Locale
  mine: CitizenSubmissions
  preview: boolean
}) {
  const done = mine.byTarget[target.id]

  return (
    <Card
      data-testid="target-card"
      className="flex flex-col items-center gap-3 p-4 pt-5 text-center shadow-none transition-colors hover:border-accent/60 hover:bg-[color-mix(in_srgb,var(--accent)_10%,white)]"
    >
      <div>
        <div data-testid="target-name" className="text-base leading-tight font-extrabold">
          {target.fullName}
        </div>
        <div className="mt-0.5 text-xs font-semibold text-gray">
          {[target.role, target.district].filter(Boolean).join(' · ')}
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {target.politicalGroup && <Pill tone="outline">{target.politicalGroup}</Pill>}
        <Pill tone="accent-soft" className="gap-1">
          <span data-testid="target-count" className="font-extrabold text-accent">
            {formatCount(target.submissionCount)}
          </span>
          interpell.
        </Pill>
      </div>
      <div className="mt-0.5 flex gap-1.5">
        {target.channels.map((channel) => (
          <span
            key={channel.id}
            title={channelLabel(channel.type)}
            className="grid size-7.5 place-items-center rounded-full border-[length:var(--bd-w)] border-ink text-ink"
          >
            <ChannelIcon type={channel.type} size={15} />
          </span>
        ))}
      </div>
      {preview ? (
        <Button size="sm" full className="mt-1" disabled>
          Interpeller →
        </Button>
      ) : (
        <InterpellerModal
          target={target}
          citizen={citizen}
          lang={lang}
          trigger={
            // Once done, only the button changes: a line or a badge more would make
            // every card of the row taller. It stays clickable, a repeat is welcome.
            done ? (
              <Button
                variant="soft"
                size="sm"
                full
                className="mt-1"
                data-testid="target-done"
                title={doneLabel(done, lang)}
              >
                Déjà interpellé·e
              </Button>
            ) : (
              <Button size="sm" full className="mt-1">
                Interpeller →
              </Button>
            )
          }
        />
      )}
    </Card>
  )
}
