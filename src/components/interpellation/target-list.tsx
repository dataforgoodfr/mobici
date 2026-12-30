'use client'

import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Display } from '@/components/brand/display'
import {
  AroundMe,
  AroundMeLoading,
  type AroundMeState,
} from '@/components/interpellation/around-me'
import { TargetCard } from '@/components/interpellation/target-card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { AccountIdentity } from '@/lib/auth/account'
import type { Locale } from '@/lib/locale'
import type { ResolvedTarget } from '@/lib/resolveTarget'
import type { CitizenSubmissions } from '@/lib/submissions'

const SORTS = ['moins', 'plus', 'autour'] as const
type Sort = (typeof SORTS)[number]
const isSort = (value: string): value is Sort => (SORTS as readonly string[]).includes(value)

/**
 * Search + sort run in memory over the full target list handed down from the
 * server. Deliberate for V0: it matches the prototype's instant filtering,
 * needs no API route or loading state, and is honest for today's target
 * counts (a handful per campaign). Revisit once a campaign has hundreds of
 * targets — move to `searchParams` + a server-side query at that point.
 */
export function TargetList({
  targets,
  citizen,
  lang,
  mine,
  preview,
}: {
  targets: ResolvedTarget[]
  citizen: AccountIdentity | null
  lang: Locale
  mine: CitizenSubmissions
  preview: boolean
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('moins')
  const [around, setAround] = useState<AroundMeState>({ status: 'idle' })
  // Without any area, every address would match nobody.
  const hasAreas = useMemo(() => targets.some((target) => target.area), [targets])

  // The address tab narrows the list first, so the empty state can tell « no one at this address » from « no such name ».
  const nearby = useMemo(
    () =>
      sort !== 'autour'
        ? targets
        : targets.filter(
            (target) => around.status === 'done' && around.areas.includes(target.area ?? ''),
          ),
    [targets, sort, around],
  )

  const sorted = useMemo(() => {
    const q = query.toLowerCase()
    return nearby
      .filter((target) =>
        [target.fullName, target.politicalGroup, target.district, target.role]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q),
      )
      .sort((a, b) =>
        sort === 'plus'
          ? b.submissionCount - a.submissionCount
          : a.submissionCount - b.submissionCount,
      )
  }, [nearby, query, sort])

  return (
    <section className="mx-auto max-w-[var(--container-max)] px-6 pt-[var(--section-y)]">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-4">
        <Display as="h2" className="text-[clamp(1.75rem,4vw,2.5rem)]">
          Choisis qui interpeller
        </Display>
        <p className="max-w-90 text-sm">
          On te suggère de commencer par{' '}
          {hasAreas ? (
            <b>les élu·es autour de toi, pour avoir plus d&apos;impact.</b>
          ) : (
            <>
              les <b>moins sollicité·es</b> : c&apos;est là que ta voix change le plus.
            </>
          )}
        </p>
      </div>

      <div className="mt-5 mb-10 flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <label htmlFor="target-search" className="sr-only">
            Chercher une cible par nom, groupe ou département
          </label>
          <Search
            aria-hidden
            size={18}
            className="absolute top-1/2 left-4 -translate-y-1/2 text-gray"
          />
          <input
            id="target-search"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Chercher par nom, groupe, département…"
            className="w-full rounded-full border-[length:var(--bd-w)] border-ink bg-card py-3 pr-4 pl-11 text-sm font-semibold text-ink outline-none"
          />
        </div>
        <ToggleGroup
          className="flex-wrap rounded-3xl" // three labels do not fit one phone row
          value={[sort]}
          onValueChange={(values) => {
            const [next] = values
            if (next && isSort(next)) {
              setSort(next)
              setAround({ status: 'idle' }) // the address input does not survive a tab switch
            }
          }}
        >
          <ToggleGroupItem value="moins">Moins sollicité·es</ToggleGroupItem>
          <ToggleGroupItem value="plus">Plus sollicité·es</ToggleGroupItem>
          {hasAreas && <ToggleGroupItem value="autour">Autour de moi</ToggleGroupItem>}
        </ToggleGroup>
      </div>

      {sort === 'autour' && <AroundMe onChange={setAround} />}

      {sort === 'autour' && around.status !== 'done' ? (
        around.status === 'loading' ? (
          <AroundMeLoading />
        ) : around.status === 'error' ? (
          <p role="alert" className="py-16 text-center font-semibold text-gray">
            La recherche a échoué, réessaie dans un instant.
          </p>
        ) : null
      ) : sorted.length === 0 ? (
        <p className="py-16 text-center font-semibold text-gray">
          {sort !== 'autour' || nearby.length > 0
            ? `Personne ne correspond à « ${query} ».`
            : 'Personne ne correspond à cette adresse.'}
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-[var(--gap)]">
          {sorted.map((target) => (
            <TargetCard
              key={target.id}
              target={target}
              citizen={citizen}
              lang={lang}
              mine={mine}
              preview={preview}
            />
          ))}
        </div>
      )}
    </section>
  )
}
