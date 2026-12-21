import { Forbidden, type CollectionConfig } from 'payload'

import { isAdmin, isAdminUser } from '@/access'

/**
 * Platform administrators — the admin-panel login (password auth).
 *
 * Distinct from `citizens`, the public-site accounts, so the two sessions use
 * different cookies and different access rules.
 */
export const Admins: CollectionConfig = {
  slug: 'admins',
  admin: {
    useAsTitle: 'email',
  },
  access: {
    read: isAdmin,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
    unlock: isAdmin,
  },
  auth: true,
  hooks: {
    beforeOperation: [
      ({ operation, req }) => {
        // Payload's `refreshOperation` looks `req.user.id` up in this collection without
        // checking `req.user` comes from it: a citizen would get a 500, not a 403.
        if (operation === 'refresh' && !isAdminUser(req.user)) throw new Forbidden(req.t)
      },
    ],
  },
  fields: [
    // Email added by default
    // Add more fields as needed
  ],
}
