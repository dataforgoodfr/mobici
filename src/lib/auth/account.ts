import type { Payload, PayloadRequest } from 'payload'

import { findAccountByToken, readSessionToken } from '@/lib/auth/session'
import type { Account } from '@/payload-types'

/**
 * The signed-in account, or `null`. The only way to know who is acting on the
 * public site: `req.user` is always a platform admin, never an account.
 */
export const getAccount = async (payload: Payload, headers: Headers): Promise<Account | null> => {
  const token = readSessionToken(headers)
  return token ? findAccountByToken(payload, token) : null
}

/**
 * What a CLIENT component is allowed to know about the signed-in account: the
 * email an action is keyed on, and the pseudo it is shown under.
 *
 * Deliberately not the `Account` document: a prop on a client component is
 * serialised into the RSC payload and shipped to the browser. `accounts` will
 * keep growing; this type is what stops that growth from leaking into every page.
 */
export type AccountIdentity = { email: string; pseudo: string }

export const toAccountIdentity = (account: Account): AccountIdentity => ({
  email: account.email,
  pseudo: account.pseudo,
})

/**
 * The account behind an email address its owner has just proved they can read.
 * Only call it once that proof is made: it marks the address as verified.
 *
 * Returns `null` when the account is new and no pseudo was given, rather than
 * invent a public display name out of the email. An existing pseudo is kept.
 */
export const findOrCreateVerifiedAccount = async (
  req: PayloadRequest,
  { email, pseudo }: { email: string; pseudo?: string },
): Promise<Account | null> => {
  const { payload } = req
  const { docs } = await payload.find({
    collection: 'accounts',
    where: { email: { equals: email } },
    limit: 1,
    req,
  })
  const existing = docs[0]

  if (existing?.emailVerified) return existing

  // An admin created this row (e.g. importing paper-petition signers).
  if (existing) {
    return payload.update({
      collection: 'accounts',
      id: existing.id,
      data: { emailVerified: true },
      req,
    })
  }

  if (!pseudo) return null
  return payload.create({
    collection: 'accounts',
    data: { email, pseudo, emailVerified: true },
    req,
  })
}
