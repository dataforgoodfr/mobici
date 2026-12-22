import 'dotenv/config'
import { execFileSync } from 'node:child_process'

/**
 * Pushes the schema once, before the test files run in parallel: on an empty
 * database (CI, or after a schema change) each file's Payload init would create
 * the same tables at the same time and fail with « already exists ». In its own
 * process, so no connection is left open to keep Vitest from exiting.
 */
export function setup(): void {
  execFileSync('node_modules/.bin/payload', ['run', 'tests/int/pushSchema.ts'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL_TEST, // as in vitest.setup.ts
      NODE_OPTIONS: '--no-deprecation',
    },
  })
}
