'use client'

import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export type AroundMeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'done'; areas: string[] }

type Suggestion = { label: string; type: string; lat: number; lon: number }

const MUNICIPALITY_HINT = 'Ajoute ta rue pour un résultat plus précis'

const GEOCODER = 'https://data.geopf.fr/geocodage/search'

/**
 * Address search for the « Autour de moi » filter. Both lookups run from the
 * browser: the geocoder gets the typed text, our own endpoint gets a point —
 * neither is stored, which is what the panel's copy promises.
 */
export function AroundMe({ onChange }: { onChange: (state: AroundMeState) => void }) {
  const [query, setQuery] = useState('')
  // null until the geocoder has answered
  const [results, setResults] = useState<Suggestion[] | 'failed' | null>(null)
  const [picked, setPicked] = useState<Suggestion | null>(null)
  const lookup = useRef<AbortController | null>(null)

  // A lookup finishing after the panel is gone would repopulate the list with an address the input no longer shows.
  useEffect(() => () => lookup.current?.abort(), [])

  // Derived rather than cleared in the effect: stale suggestions just stop showing.
  // The geocoder answers 400 to text that does not start with a letter or a number.
  const text = query.replace(/^[^\p{L}\p{N}]+/u, '').trimEnd()
  const searching = text.length >= 3 && picked?.label !== query

  useEffect(() => {
    if (!searching) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${GEOCODER}?${new URLSearchParams({ q: text, autocomplete: '1', limit: '5' })}`,
          { signal: controller.signal },
        )
        // 400 = text the geocoder cannot parse (« -rue »), not an outage.
        if (res.status === 400) return setResults([])
        if (!res.ok) throw new Error(String(res.status))
        const { features } = await res.json()
        setResults(
          features.map((f: GeocoderFeature) => ({
            label: f.properties.label,
            type: f.properties.type,
            lon: f.geometry.coordinates[0],
            lat: f.geometry.coordinates[1],
          })),
        )
      } catch {
        // aborted by the next keystroke: not a failure
        if (!controller.signal.aborted) setResults('failed')
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, searching])

  async function pick(suggestion: Suggestion) {
    setPicked(suggestion)
    setQuery(suggestion.label)
    setResults(null)
    onChange({ status: 'loading' })
    lookup.current?.abort()
    const controller = (lookup.current = new AbortController())
    try {
      const res = await fetch(`/api/areas/lookup?lat=${suggestion.lat}&lon=${suggestion.lon}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error(String(res.status))
      const { areas } = (await res.json()) as { areas: { code: string }[] }
      onChange({ status: 'done', areas: areas.map((a) => a.code) })
    } catch {
      // aborted = the citizen moved on; their newer input owns the state
      if (!controller.signal.aborted) onChange({ status: 'error' })
    }
  }

  const found = searching && Array.isArray(results) ? results : []
  let status = ''
  if (searching && results === 'failed')
    status = 'La recherche d’adresse est indisponible, réessaie dans un instant.'
  else if (searching && results)
    status = found.length ? `${found.length} adresse(s) proposée(s)` : 'Aucune adresse trouvée.'

  return (
    <div className="relative mb-5 rounded-[var(--radius)] bg-ink p-4 text-white">
      <label htmlFor="around-me-address" className="mb-3 block text-sm font-bold">
        Entrez votre adresse pour retrouver les élu·es qui vous représentent
      </label>
      <input
        id="around-me-address"
        type="text"
        autoComplete="off"
        maxLength={200} // the geocoder's limit
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setPicked(null)
          lookup.current?.abort()
          onChange({ status: 'idle' })
        }}
        placeholder="Ex : rue de la république grenoble"
        className="w-full rounded-[var(--radius)] bg-card px-4 py-3.5 text-[0.97rem] font-semibold text-ink outline-none"
      />
      {found.length > 0 && (
        <ul className="absolute right-4 left-4 z-10 mt-1 overflow-hidden rounded-[var(--radius)] border-[length:var(--bd-w)] border-ink bg-card text-ink">
          {found.map((s) => (
            <li key={`${s.label}${s.lat}${s.lon}`}>
              <button
                type="button"
                onClick={() => pick(s)}
                className="w-full px-4 py-2.5 text-left text-sm font-semibold hover:bg-soft"
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* always mounted so screen readers hear it change; the list itself is enough on screen */}
      <p role="status" className={found.length ? 'sr-only' : 'mt-3 text-sm font-bold empty:mt-0'}>
        {status}
      </p>
      <p className="mt-3 text-sm text-white/75">
        {picked?.type === 'municipality'
          ? MUNICIPALITY_HINT
          : 'Le numéro de rue n’est pas nécessaire. Aucun accès à votre position n’est autorisé et aucune donnée n’est conservée.'}
      </p>
    </div>
  )
}

export function AroundMeLoading() {
  return (
    <p role="status" className="flex flex-col items-center gap-3 py-16 font-semibold text-gray">
      <Loader2 aria-hidden className="animate-spin text-ink" />
      Recherche des élu·es associé·es à votre adresse…
    </p>
  )
}

type GeocoderFeature = {
  properties: { label: string; type: string }
  geometry: { coordinates: [number, number] }
}
