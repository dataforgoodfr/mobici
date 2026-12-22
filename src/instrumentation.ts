import { getAuthConfig } from '@/lib/auth/config'
import { getServerURL } from '@/lib/serverURL'

// Runs when the server boots, unlike Payload's `onInit`, which waits for the first
// request. Skipped during `next build`, which has no runtime environment.
export const register = () => {
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  getServerURL()
  getAuthConfig()
}
