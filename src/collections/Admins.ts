import type { CollectionConfig } from 'payload'

import { isAdmin } from '@/access'

/**
 * Platform administrators — the admin-panel login (password auth).
 *
 * The only Payload auth collection. People on the public site are `accounts`,
 * whose sessions are independent of this one.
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
  fields: [
    // Email added by default
    // Add more fields as needed
  ],
}
