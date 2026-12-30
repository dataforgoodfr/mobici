import type { CollectionConfig } from 'payload'

import { anyone, isAdmin } from '@/access'

export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    read: anyone,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
    // The S3 plugin's own field, which it only adds when enabled: see `storagePlugin()`.
    { name: '_objectKey', type: 'text', admin: { hidden: true, readOnly: true } },
  ],
  upload: true,
}
