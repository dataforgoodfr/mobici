import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { nobody } from './access'
import { Admins } from './collections/Admins'
import { Media } from './collections/Media'
import { Organizations } from './collections/Organizations'
import { Interpellations } from './collections/Interpellations'
import { Petitions } from './collections/Petitions'
import { areasLookup } from './endpoints/areasLookup'
import { CampaignTargets } from './collections/CampaignTargets'
import { InterpellationSubmissions } from './collections/InterpellationSubmissions'
import { PetitionSignatures } from './collections/PetitionSignatures'
import { Accounts } from './collections/Accounts'
import { Memberships } from './collections/Memberships'
import { AccountSessions } from './collections/AccountSessions'
import { MagicLinks } from './collections/MagicLinks'
import { deleteExpiredMagicLinks } from './jobs/deleteExpiredMagicLinks'
import { emailAdapter } from './lib/email'
import { ensureBucket, storagePlugin } from './lib/storage'
import { migrations } from './migrations'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const config = buildConfig({
  // Deliberately NOT set: Payload's own `url` field on uploads hardcodes
  // `relative: false` once `serverURL` is set (`uploads/getBaseFields.js`),
  // switching every media URL from relative to absolute — which then needs
  // `next.config.ts`'s `images.remotePatterns`, and has a documented history
  // of its own bugs (redirect loops, doubled origins, thumbnail URL
  // mismatches — payloadcms/payload#14918, #12171, #3097). The one place an
  // absolute origin is needed (the magic-link email URL,
  // `src/lib/serverURL.ts`) reads `PAYLOAD_PUBLIC_SERVER_URL` directly
  // instead, so that need doesn't leak into every upload URL in the app.
  admin: {
    user: Admins.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  email: emailAdapter,
  endpoints: [areasLookup],
  collections: [
    Admins,
    Media,
    Organizations,
    Interpellations,
    Petitions,
    CampaignTargets,
    InterpellationSubmissions,
    PetitionSignatures,
    Accounts,
    AccountSessions,
    Memberships,
    MagicLinks,
  ],
  // Editorial content is authored per locale; slugs, emails, handles, counters and
  // everything on the submission/signature side stay single-valued.
  localization: {
    locales: ['fr', 'en'],
    defaultLocale: 'fr',
    fallback: true,
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
      // Only set by the int tests (`vitest.setup.ts`). Unset: pg's default of 10.
      max: Number(process.env.DATABASE_POOL_MAX) || undefined,
    },
    // Runs any pending migrations at payload.init() when push is off (i.e.
    // in production — push stays on by default in dev).
    prodMigrations: migrations,
  }),
  sharp,
  plugins: [storagePlugin()],
  onInit: ensureBucket,
  // Runs inside the Node server, from its first API or admin request on. No role
  // may drive it: Payload's defaults would let any signed-in citizen do so.
  jobs: {
    tasks: [deleteExpiredMagicLinks],
    autoRun: [{ queue: 'default' }],
    access: { run: () => false, queue: () => false, cancel: () => false },
    jobsCollectionOverrides: ({ defaultJobsCollection }) => ({
      ...defaultJobsCollection,
      access: { read: nobody, create: nobody, update: nobody, delete: nobody },
    }),
  },
})

export default config.then((sanitized) => {
  // Payload adds this global itself, open to any signed-in user, with no option to override it.
  // `!`: better to fail at boot than to leave it open if Payload ever renames it.
  const stats = sanitized.globals.find((global) => global.slug === 'payload-jobs-stats')!
  Object.assign(stats.access, { read: nobody, update: nobody })
  return sanitized
})
