import type { CollectionConfig } from 'payload'

import { nobody } from '@/access'

/**
 * One signed-in device. Deleting the row signs it out.
 *
 * Fully server-side: no role can read or write it through the API.
 */
export const AccountSessions: CollectionConfig = {
  slug: 'account-sessions',
  labels: { singular: 'Account session', plural: 'Account sessions' },
  admin: {
    hidden: true,
    group: 'Citizens',
  },
  access: {
    read: nobody,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  fields: [
    {
      name: 'account',
      type: 'relationship',
      relationTo: 'accounts',
      required: true,
      index: true,
    },
    {
      // Only the hash is stored — a leaked table must not grant anyone a session.
      name: 'tokenHash',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      // How the person proved who they are: some pages will accept only some methods.
      name: 'method',
      type: 'select',
      required: true,
      options: [
        { label: 'magic-link', value: 'magic-link' },
        { label: 'oidc', value: 'oidc' },
      ],
    },
    {
      name: 'expiresAt',
      type: 'date',
      required: true,
    },
    // The rest is only set on OIDC sessions.
    {
      // The provider's session id, which its back-channel logout names.
      name: 'oidcSid',
      type: 'text',
      index: true,
    },
    {
      // Sent back on logout, so the provider asks for no confirmation.
      name: 'idToken',
      type: 'text',
    },
    {
      // Encrypted (`src/lib/auth/secretBox.ts`).
      name: 'refreshToken',
      type: 'text',
    },
    {
      // Also the refresh lock, see `claimRefresh()`.
      name: 'accessTokenExpiresAt',
      type: 'date',
    },
  ],
}
