import { RichText as RichTextRenderer } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { cn } from '@/lib/utils'

const RICH_TEXT_CLASS =
  '[&>*+*]:mt-3 [&_a]:font-semibold [&_a]:underline [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:leading-normal [&_ul]:list-disc [&_ul]:pl-6 [&_h2]:text-h3 [&_h2]:font-extrabold [&_h3]:text-h4 [&_h3]:font-bold [&>*+h2]:mt-8 [&>*+h3]:mt-6'

/**
 * Wraps Payload's `RichText` with the spacing, heading, list and link styles shared by every
 * rich text. The generated type for these fields in `payload-types.ts` is a structural
 * `{ root: {...} }` object, not `SerializedEditorState` — this is the one place that cast happens.
 */
export function RichText({
  data,
  className,
}: {
  data?: { root: unknown } | null
  className?: string
}) {
  if (!data) return null

  return (
    <RichTextRenderer
      data={data as SerializedEditorState}
      className={cn(RICH_TEXT_CLASS, className)}
    />
  )
}
