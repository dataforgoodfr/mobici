import { sql } from 'drizzle-orm'
import { ValidationError, type Payload, type PayloadRequest, type Where } from 'payload'

import { findSession, readSessionToken } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import type { Account } from '@/payload-types'

/**
 * The signed-in account, or `null`. The only way to know who is acting on the
 * public site: `req.user` is always a platform admin, never an account.
 */
export const getAccount = async (payload: Payload, headers: Headers): Promise<Account | null> => {
  const token = readSessionToken(headers)
  return token ? ((await findSession(payload, token))?.account ?? null) : null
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

const findOne = async (req: PayloadRequest, where: Where): Promise<Account | undefined> =>
  (await req.payload.find({ collection: 'accounts', where, limit: 1, req })).docs[0]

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
  const existing = await findOne(req, { email: { equals: email } })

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

/** A person as their identity provider describes them. The email must be verified there. */
export type OidcIdentity = { issuer: string; subject: string; email: string; pseudo: string }

/**
 * The account behind an OIDC identity. It is recognised by `(issuer, subject)`; the
 * email only serves once, to join an account that exists already. A later change of
 * email at the provider is ignored here, or it could collide with someone's account.
 *
 * Returns `null` when that email's account belongs to another OIDC identity.
 */
export const findOrCreateOidcAccount = async (
  req: PayloadRequest,
  { issuer, subject, email, pseudo }: OidcIdentity,
): Promise<Account | null> => {
  const { payload } = req

  const findLinked = () =>
    findOne(req, {
      and: [{ oidcIssuer: { equals: issuer } }, { oidcSubject: { equals: subject } }],
    })

  /** `undefined` when nobody has this identity nor this email. */
  const findOrJoin = async (): Promise<Account | null | undefined> => {
    const linked = await findLinked()
    if (linked) return linked

    const sameEmail = await findOne(req, { email: { equals: email } })
    if (!sameEmail) return undefined

    // The condition is in the UPDATE: two identities joining at once must not
    // overwrite each other. The loser may still be this very identity.
    await getDb(req).execute(
      sql`UPDATE accounts
          SET oidc_issuer = ${issuer}, oidc_subject = ${subject}, email_verified = true, updated_at = now()
          WHERE id = ${sameEmail.id} AND oidc_subject IS NULL`,
    )
    return (await findLinked()) ?? null
  }

  const existing = await findOrJoin()
  if (existing !== undefined) return existing

  try {
    return await payload.create({
      collection: 'accounts',
      data: { email, pseudo, emailVerified: true, oidcIssuer: issuer, oidcSubject: subject },
      req,
    })
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error
    // Another sign-in created it in the meantime. Still nobody: the email is malformed.
    const raced = await findOrJoin()
    if (raced === undefined) throw error
    return raced
  }
}
