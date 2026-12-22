import type { PayloadRequest } from 'payload'

import { accountSessionCookie, createAccountSession } from '@/lib/auth/session'

/** Request headers of a browser signed in as this account. */
export const signedInHeaders = async (req: PayloadRequest, accountId: number): Promise<Headers> => {
  const token = await createAccountSession(req, accountId, 'magic-link')
  return new Headers({ Cookie: accountSessionCookie(token).split(';')[0] })
}
