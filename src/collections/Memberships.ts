import type { CollectionConfig } from 'payload'

import { isAdmin } from '@/access'

/**
 * The right to run an organization's campaigns. Signing in gives none by itself:
 * an admin adds the membership here, or the identity provider does when
 * `OIDC_SYNC_MEMBERSHIPS` is on (`src/lib/memberships.ts`).
 */
export const Memberships: CollectionConfig = {
  slug: 'memberships',
  labels: { singular: 'Membership', plural: 'Memberships' },
  admin: {
    useAsTitle: 'id',
    defaultColumns: ['account', 'organization', 'source', 'createdAt'],
    group: 'Mobilisations',
  },
  access: {
    read: isAdmin,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  // `source` is part of it: the one an admin gave must survive the provider's.
  indexes: [{ fields: ['account', 'organization', 'source'], unique: true }],
  fields: [
    {
      name: 'account',
      type: 'relationship',
      relationTo: 'accounts',
      required: true,
      index: true,
    },
    {
      name: 'organization',
      type: 'relationship',
      relationTo: 'organizations',
      required: true,
      index: true,
    },
    {
      name: 'source',
      type: 'select',
      required: true,
      defaultValue: 'admin',
      options: [
        { label: 'admin', value: 'admin' },
        { label: 'oidc', value: 'oidc' },
      ],
      admin: {
        readOnly: true,
        description:
          'Who gave it. « oidc » ones are updated when the person signs in through the identity provider: delete them here if someone leaves.',
      },
    },
  ],
}
