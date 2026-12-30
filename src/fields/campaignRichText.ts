import {
  BoldFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type { RichTextField } from 'payload'

/**
 * A text campaigners also write in the dashboard. Allows only what `src/lib/richText.ts` keeps
 * there: anything more would be lost the next time they save.
 */
export const campaignRichText = (name: string, description: string): RichTextField => ({
  name,
  type: 'richText',
  localized: true,
  editor: lexicalEditor({
    features: [
      ParagraphFeature(),
      BoldFeature(),
      ItalicFeature(),
      LinkFeature({ enabledCollections: [], disableAutoLinks: true }),
      UnorderedListFeature(),
      OrderedListFeature(),
      InlineToolbarFeature(),
    ],
  }),
  admin: { description },
})
