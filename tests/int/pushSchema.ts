// Run by vitest.globalSetup.ts through `payload run`: in dev mode, Payload's init pushes the schema.
import { getPayload } from 'payload'

import config from '../../src/payload.config'

await getPayload({ config })
process.exit(0)
