import type { TextField, Validate } from 'payload'
import { text } from 'payload/shared'

/** Accent-stripping, URL-safe slugify. « Loi Duplomb : on veut… » → `loi-duplomb-on-veut` */
export const slugify = (input: string): string =>
  input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/**
 * Slug field, derived from `from` when left empty.
 *
 * Not `localized`: the slug is part of the URL (`/:organization/:slug`) and must
 * resolve to the same document in every locale.
 */
export const slugField = (from = 'title'): TextField => ({
  name: 'slug',
  type: 'text',
  required: true,
  index: true,
  admin: {
    position: 'sidebar',
    description: 'Used in the URL. Leave empty to generate it from the title.',
  },
  hooks: {
    beforeValidate: [
      ({ value, data }) => {
        if (typeof value === 'string' && value.trim().length > 0) return slugify(value)

        // `title` is localized, so it is only a string when a single locale is
        // requested — which is the case for every normal write.
        const source = data?.[from]
        return typeof source === 'string' ? slugify(source) : value
      },
    ],
  },
})

/**
 * The routes next to `[organization]` in `src/app/(frontend)/[lang]/`: they win over an
 * organization with the same slug, whose page would silently disappear.
 */
export const RESERVED_ORGANIZATION_SLUGS = [
  'connexion',
  'dashboard',
  'pages', // not a route yet: #35
]

// A custom `validate` replaces Payload's default one, so `required` and length checks run here.
// Typed loosely so it fits `slugField`'s `TextField` union, `hasMany` branch included.
export const validateOrganizationSlug: Validate<unknown, unknown, unknown, TextField> = (
  value,
  options,
) =>
  typeof value === 'string' && RESERVED_ORGANIZATION_SLUGS.includes(value)
    ? 'This slug is reserved.'
    : text(value as string, options as Parameters<typeof text>[1])
