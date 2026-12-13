import type { TaskConfig } from 'payload'

/** How long an expired link is kept, for debugging. */
const RETENTION_MS = 24 * 60 * 60 * 1000

export const deleteExpiredMagicLinks: TaskConfig<{ input: object; output: object }> = {
  slug: 'delete-expired-magic-links',
  schedule: [{ cron: '0 * * * *', queue: 'default' }],
  handler: async ({ req }) => {
    // Used or not: an expired link serves no purpose. One query, no per-row hooks to run.
    await req.payload.db.deleteMany({
      collection: 'magic-links',
      where: { expiresAt: { less_than: new Date(Date.now() - RETENTION_MS).toISOString() } },
      req,
    })
    return { output: {} }
  },
}
