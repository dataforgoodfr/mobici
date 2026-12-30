import {
  BoldFeature,
  HeadingFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'

import { isAdmin, publishedCampaignOrAdmin } from '@/access'
import { slugField } from '@/fields/slug'
import { requiredInDefaultLocale } from '@/fields/validation'

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Page', plural: 'Pages' },
  orderable: true,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'status', 'showInFooter'],
  },
  access: {
    read: publishedCampaignOrAdmin,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      localized: true,
      validate: requiredInDefaultLocale('A title is required.'),
    },
    { ...slugField(), unique: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: [
        { label: 'draft', value: 'draft' },
        { label: 'published', value: 'published' },
      ],
      admin: {
        position: 'sidebar',
        description: 'Drafts are hidden from the public site.',
      },
    },
    {
      name: 'showInFooter',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Links follow the order of the pages list: drag its rows to change it.',
      },
    },
    {
      name: 'text',
      type: 'richText',
      localized: true,
      // Every format offered here needs its style in `rich-text.tsx`.
      editor: lexicalEditor({
        features: [
          ParagraphFeature(),
          // The page's title is the h1.
          HeadingFeature({ enabledHeadingSizes: ['h2', 'h3'] }),
          BoldFeature(),
          ItalicFeature(),
          LinkFeature({ enabledCollections: [] }),
          UnorderedListFeature(),
          OrderedListFeature(),
          InlineToolbarFeature(),
        ],
      }),
    },
  ],
}
