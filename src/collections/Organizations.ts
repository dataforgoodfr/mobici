import type { CollectionConfig } from 'payload'

import { anyone, isAdmin } from '@/access'
import { createInterpellation } from '@/endpoints/manageInterpellation'
import { slugField, validateOrganizationSlug } from '@/fields/slug'
import { validateOrganizationColor } from '@/lib/organizationColor'

export const Organizations: CollectionConfig = {
  slug: 'organizations',
  labels: { singular: 'Organization', plural: 'Organizations' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'updatedAt'],
    group: 'Mobilisations',
  },
  access: {
    read: anyone,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  endpoints: [createInterpellation],
  hooks: {
    // `memberships.organization` is required, so the foreign key alone would refuse.
    beforeDelete: [
      ({ id, req }) =>
        req.payload.delete({
          collection: 'memberships',
          where: { organization: { equals: id } },
          req,
        }),
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    { ...slugField('name'), unique: true, validate: validateOrganizationSlug },
    {
      name: 'shortName',
      type: 'text',
      maxLength: 4,
      admin: {
        position: 'sidebar',
        description: 'Initials used for the avatar when no logo is set (e.g. "TV").',
      },
    },
    {
      name: 'color',
      type: 'text',
      admin: {
        position: 'sidebar',
        description:
          "Main colour of the organization's pages, hex (e.g. #0f7a5a). Light colours are refused. Empty: mobici's colours.",
      },
      validate: validateOrganizationColor,
    },
    {
      name: 'logo',
      type: 'upload',
      relationTo: 'media',
    },
    {
      name: 'description',
      type: 'textarea',
      localized: true,
    },
    {
      name: 'interpellations',
      type: 'join',
      collection: 'interpellations',
      on: 'organization',
      admin: { defaultColumns: ['title', 'status', 'submissionCount'] },
    },
    {
      name: 'petitions',
      type: 'join',
      collection: 'petitions',
      on: 'organization',
      admin: { defaultColumns: ['title', 'status', 'signatureCount'] },
    },
  ],
}
