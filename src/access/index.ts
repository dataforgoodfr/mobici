import type { Access, FieldAccess, PayloadRequest } from 'payload'

/**
 * `req.user` is only ever a platform admin: `admins` is the one Payload auth
 * collection. People on the public site are `accounts`, resolved by
 * `getAccount()` (`src/lib/auth/account.ts`) and never seen by these rules.
 */
export const isAdminUser = (user: PayloadRequest['user']): boolean =>
  Boolean(user && user.collection === 'admins')

export const anyone: Access = () => true

export const nobody: Access = () => false

export const isAdmin: Access = ({ req }) => isAdminUser(req.user)

export const isAdminFieldLevel: FieldAccess = ({ req }) => isAdminUser(req.user)

/** Admins see everything; the public only sees campaigns, and editable pages, that are not drafts. */
export const publishedCampaignOrAdmin: Access = ({ req }) => {
  if (isAdminUser(req.user)) return true
  return { status: { not_equals: 'draft' } }
}

/**
 * Same rule, one relationship hop away — used by `campaign-targets`, whose
 * visibility follows the campaign it belongs to.
 */
export const publishedCampaignOrAdminViaCampaign: Access = ({ req }) => {
  if (isAdminUser(req.user)) return true
  return { 'campaign.status': { not_equals: 'draft' } }
}
