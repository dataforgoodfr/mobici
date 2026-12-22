import { MAX_ANSWER_LENGTH } from '@/lib/limits'

export type Answer = { label: string; value?: string }

/**
 * Turns the client's answers into the snapshot stored with a signature or a
 * submission. The client only ever sends `{ index, value }` — the label is
 * looked up in the campaign's own field definitions, in the locale it was asked
 * in. So the stored label is guaranteed to be the one actually shown
 * (CLAUDE.md's « Snapshot, don't reference »), and a client cannot invent labels
 * for a row admins will read.
 *
 * `index` is the position in the RAW field array — the same convention
 * `resolveAdditionalFields` (`src/lib/campaigns.ts`) and `resolveTarget`
 * (`src/lib/resolveTarget.ts`) emit when they build the forms. They have to agree.
 *
 * One answer per field, the last one winning. Returns `null` when an answer is
 * over `MAX_ANSWER_LENGTH`: the caller rejects the whole request.
 */
export const snapshotAnswers = (
  fields: { label?: string | null }[] | null | undefined,
  raw: unknown,
): Answer[] | null | undefined => {
  if (!Array.isArray(raw)) return undefined

  // Keyed by field index, so a repeated index cannot add a second row.
  const answers: Answer[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const { index, value } = entry as Record<string, unknown>
    if (typeof index !== 'number' || typeof value !== 'string') continue
    const label = fields?.[index]?.label
    const trimmed = value.trim()
    if (!label || !trimmed) continue
    if (trimmed.length > MAX_ANSWER_LENGTH) return null
    answers[index] = { label, value: trimmed }
  }

  // `filter` skips the holes left by unanswered fields.
  const kept = answers.filter(Boolean)
  return kept.length > 0 ? kept : undefined
}

/** Revalidates a stored snapshot: `magic-links.intent.payload` is `json`, so `unknown`. */
export const readAnswers = (raw: unknown): Answer[] | undefined =>
  Array.isArray(raw)
    ? raw.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return []
        const { label, value } = entry as Record<string, unknown>
        if (typeof label !== 'string') return []
        return [{ label, value: typeof value === 'string' ? value : undefined }]
      })
    : undefined
