import { cleanRichText, type RichTextState } from '@/lib/richText'

/** One paragraph per argument, as the dashboard would post it. */
export const richText = (...paragraphs: string[]): RichTextState =>
  cleanRichText({
    root: {
      type: 'root',
      children: paragraphs.map((text) => ({
        type: 'paragraph',
        children: [{ type: 'text', text }],
      })),
    },
  })!
