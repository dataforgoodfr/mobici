import type { CollectionConfig, TextField } from 'payload'

import { isAdmin } from '@/access'
import { logoutAccount } from '@/endpoints/auth/session'
import { confirmMagicLink, requestMagicLink } from '@/endpoints/auth/magicLink'
import { oidcEndpoints } from '@/endpoints/auth/oidc'
import { deleteAllAccountSessions } from '@/lib/auth/session'
import { MAX_PSEUDO_LENGTH } from '@/lib/limits'

// A cleared input is stored as '', and two of those would break the unique index.
const emptyToNull: NonNullable<TextField['hooks']> = {
  beforeValidate: [({ value }) => (typeof value === 'string' ? value.trim() || null : value)],
}

/**
 * The people using the public site. One row per person, whatever they do there.
 *
 * Deliberately NOT a Payload auth collection: Payload would add its own routes
 * (`/refresh-token`, `/me`…) and resolve accounts into the single `req.user` it
 * keeps per request, hiding an admin session in the same browser. Sessions are
 * ours (`src/lib/auth/session.ts`), read through `getAccount()`.
 */
export const Accounts: CollectionConfig = {
  slug: 'accounts',
  labels: { singular: 'Account', plural: 'Accounts' },
  endpoints: [requestMagicLink, confirmMagicLink, logoutAccount, ...oidcEndpoints],
  // Postgres ignores rows where either is null, so accounts without OIDC never collide.
  indexes: [{ fields: ['oidcIssuer', 'oidcSubject'], unique: true }],
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'pseudo', 'emailVerified', 'createdAt'],
    group: 'Citizens',
  },
  access: {
    read: isAdmin,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    // A new address is unproven until its owner confirms a link sent to it.
    beforeChange: [
      ({ data, operation, originalDoc }) =>
        operation === 'update' && data.email !== undefined && data.email !== originalDoc?.email
          ? { ...data, emailVerified: false }
          : data,
    ],
    afterChange: [
      async ({ doc, operation, previousDoc, req }) => {
        if (operation === 'update' && doc.email !== previousDoc.email) {
          await deleteAllAccountSessions(req, doc.id)
        }
      },
    ],
    // `account` is required on both, so the foreign keys alone would refuse the delete.
    beforeDelete: [
      ({ id, req }) => deleteAllAccountSessions(req, id),
      ({ id, req }) =>
        req.payload.delete({ collection: 'memberships', where: { account: { equals: id } }, req }),
    ],
  },
  fields: [
    {
      // The identity magic links are issued against.
      name: 'email',
      type: 'email',
      required: true,
      unique: true,
      hooks: {
        beforeValidate: [
          ({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
        ],
      },
    },
    {
      name: 'pseudo',
      type: 'text',
      required: true,
      maxLength: MAX_PSEUDO_LENGTH,
      admin: { description: 'Display name. Publicly visible.' },
    },
    {
      name: 'emailVerified',
      type: 'checkbox',
      defaultValue: false,
      access: { update: () => false },
      admin: {
        readOnly: true,
        description: 'Set automatically when a magic link is confirmed, or by an OIDC sign-in.',
      },
    },
    {
      name: 'oidcIssuer',
      type: 'text',
      hooks: emptyToNull,
      admin: { description: 'Identity provider. Set on the first OIDC sign-in.' },
    },
    {
      name: 'oidcSubject',
      type: 'text',
      hooks: emptyToNull,
      admin: {
        description:
          "The person's id at the provider. Clear both fields to let another identity join this account by email.",
      },
    },
  ],
}
