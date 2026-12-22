import type { Endpoint, PayloadRequest } from 'payload'

import {
  clearAccountSessionCookie,
  deleteAccountSession,
  readSessionToken,
} from '@/lib/auth/session'

export const logoutAccount: Endpoint = {
  path: '/session/logout',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    // No cookie to clear, or a request from another site: `SameSite` keeps ours
    // out of it. Clearing anyway would let any site sign people out.
    const token = readSessionToken(req.headers)
    if (!token) return new Response(null, { status: 200 })

    await deleteAccountSession(req.payload, token)
    return new Response(null, {
      status: 200,
      headers: { 'Set-Cookie': clearAccountSessionCookie() },
    })
  },
}
