import type { TaskConfig } from 'payload'

/** How long an expired link, or an unfinished job, is kept for debugging. */
const RETENTION_MS = 24 * 60 * 60 * 1000

const SLUG = 'delete-expired-magic-links'

const cutoff = () => new Date(Date.now() - RETENTION_MS).toISOString()

export const deleteExpiredMagicLinks: TaskConfig<{ input: object; output: object }> = {
  slug: SLUG,
  schedule: [
    {
      cron: '0 * * * *',
      queue: 'default',
      hooks: {
        // A run killed midway stays « processing » for good and blocks every later one.
        // Dropping old rows also clears failed runs, which Payload keeps forever.
        beforeSchedule: async (args) => {
          await args.req.payload.db.deleteMany({
            collection: 'payload-jobs',
            where: { taskSlug: { equals: SLUG }, updatedAt: { less_than: cutoff() } },
            req: args.req,
          })
          return args.defaultBeforeSchedule!(args)
        },
      },
    },
  ],
  handler: async ({ req }) => {
    // Used or not: an expired link serves no purpose. One query, no per-row hooks to run.
    await req.payload.db.deleteMany({
      collection: 'magic-links',
      where: { expiresAt: { less_than: cutoff() } },
      req,
    })
    return { output: {} }
  },
}
