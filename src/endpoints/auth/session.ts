import type { Endpoint, PayloadRequest } from 'payload'

import { providerLogoutURL } from '@/lib/auth/oidcSession'
import {
  clearAccountSessionCookie,
  deleteAccountSession,
  findSession,
  readSessionToken,
} from '@/lib/auth/session'

/**
 * Answers `redirectTo` when the browser must also leave the identity provider, or
 * the next sign-in there would go through without asking anything.
 */
export const logoutAccount: Endpoint = {
  path: '/session/logout',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    // No cookie to clear, or a request from another site: `SameSite` keeps ours
    // out of it. Clearing anyway would let any site sign people out.
    const token = readSessionToken(req.headers)
    if (!token) return Response.json({ redirectTo: null })

    const session = await findSession(req.payload, token)
    await deleteAccountSession(req.payload, token)
    return Response.json(
      { redirectTo: session ? await providerLogoutURL(req.payload, session) : null },
      { headers: { 'Set-Cookie': clearAccountSessionCookie() } },
    )
  },
}
