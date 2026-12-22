import { ValidationError, type Payload, type Where } from 'payload'

import { getAuthConfig } from '@/lib/auth/config'
import type { Account, AccountSession } from '@/payload-types'

export type ManagedOrganization = { id: number; name: string; slug: string }

/**
 * The organizations a session may act for. Always ask with the session, not only the
 * account: a membership given by the provider counts only when it vouches for the
 * person right now, or someone removed there would come back with a magic link.
 */
export const listManagedOrganizations = async (
  payload: Payload,
  session: AccountSession & { account: Account },
): Promise<ManagedOrganization[]> => {
  const providerCounts = session.method === 'oidc' && getAuthConfig().oidc?.syncMemberships
  const { docs } = await payload.find({
    collection: 'memberships',
    where: {
      and: [
        { account: { equals: session.account.id } },
        ...(providerCounts ? [] : [{ source: { equals: 'admin' } }]),
      ],
    },
    populate: { organizations: { name: true, slug: true } },
    depth: 1,
    pagination: false,
  })

  // The same organization can come from both sources.
  const byId = new Map<number, ManagedOrganization>()
  for (const { organization } of docs) {
    if (typeof organization === 'object') {
      const { id, name, slug } = organization
      byId.set(id, { id, name, slug })
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

/**
 * Makes the account's « oidc » memberships match what the provider says, and leaves the
 * ones an admin gave alone. An alias is matched to the organization with that slug.
 */
export const syncOidcMemberships = async (
  payload: Payload,
  accountId: number,
  aliases: string[],
): Promise<void> => {
  const { docs: organizations } = await payload.find({
    collection: 'organizations',
    where: { slug: { in: aliases } },
    select: { slug: true },
    depth: 0,
    pagination: false,
  })

  // TODO: create the missing organizations, as we trust the provider for them too. Their
  // public page must first stay hidden until a campaign is published.
  const known = new Set(organizations.map(({ slug }) => slug))
  const unknown = aliases.filter((alias) => !known.has(alias))
  if (unknown.length > 0) {
    payload.logger.warn(`OIDC organizations unknown here, ignored: ${unknown.join(', ')}`)
  }

  const given: Where = {
    and: [{ account: { equals: accountId } }, { source: { equals: 'oidc' } }],
  }
  const ids = organizations.map(({ id }) => id)
  const { errors } = await payload.delete({
    collection: 'memberships',
    where: ids.length > 0 ? { and: [given, { organization: { not_in: ids } }] } : given,
  })
  if (errors.length > 0) throw new Error('Could not remove outdated memberships')

  const { docs: current } = await payload.find({
    collection: 'memberships',
    where: given,
    depth: 0,
    pagination: false,
  })
  const has = new Set(current.map(({ organization }) => organization))
  for (const organization of ids.filter((id) => !has.has(id))) {
    try {
      await payload.create({
        collection: 'memberships',
        data: { account: accountId, organization, source: 'oidc' },
      })
    } catch (error) {
      // Refused by the unique index: a parallel sign-in just added it.
      if (!(error instanceof ValidationError)) throw error
    }
  }
}
