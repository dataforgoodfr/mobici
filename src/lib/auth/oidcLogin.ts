import { jwtVerify, SignJWT } from 'jose'
import * as oidcClient from 'openid-client'
import type { Payload, PayloadRequest } from 'payload'

import { findOrCreateOidcAccount } from '@/lib/auth/account'
import { requireOidcConfig } from '@/lib/auth/config'
import { authCookie } from '@/lib/auth/cookies'
import { getOidcClient, hasRequiredRole, organizationAliases } from '@/lib/auth/oidcClient'
import { OIDC_SESSION_TTL_SECONDS, oidcSessionData } from '@/lib/auth/oidcSession'
import { createAccountSession } from '@/lib/auth/session'
import { MAX_PSEUDO_LENGTH } from '@/lib/limits'
import { syncOidcMemberships } from '@/lib/memberships'

export type LoginErrorCode =
  'provider' | 'state' | 'email-missing' | 'email-unverified' | 'access-denied' | 'email-conflict'

type LoginResult =
  | { ok: true; returnTo: string; sessionToken: string }
  | { ok: false; error: LoginErrorCode; returnTo: string }

type Flow = { state: string; nonce: string; codeVerifier: string; returnTo: string }

export const FLOW_COOKIE = 'oidc-flow'
const FLOW_TTL_SECONDS = 600
const FLOW_AUDIENCE = 'oidc-flow'
const DEFAULT_RETURN_TO = '/fr/dashboard'
const RETURN_TO_BASE = 'http://return-to.invalid'

// Browsers strip tabs and newlines and read `\` as `/`, so `/\t/evil.com` and `/\evil.com`
// both leave the origin.
export const safeReturnTo = (value: string | null | undefined): string => {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return DEFAULT_RETURN_TO
  if (/[\\\x00-\x1f\x7f]/.test(value)) return DEFAULT_RETURN_TO
  // Percent-encodes what a `Location` header cannot carry (non-Latin-1 would throw).
  const url = new URL(value, RETURN_TO_BASE)
  if (url.origin !== RETURN_TO_BASE) return DEFAULT_RETURN_TO
  const normalized = url.pathname + url.search + url.hash
  // Dot segments can collapse to `//`: `/..//evil.com` has the pathname `//evil.com`.
  return normalized.startsWith('//') ? DEFAULT_RETURN_TO : normalized
}

const secretKey = (secret: string): Uint8Array => new TextEncoder().encode(secret)

export const clearFlowCookie = (): string => authCookie(FLOW_COOKIE, '', 0)

export const startLogin = async (
  payload: Payload,
  returnTo: string | null,
): Promise<{ redirectUrl: string; setCookie: string }> => {
  const oidc = requireOidcConfig()
  const client = await getOidcClient()

  const state = oidcClient.randomState()
  const nonce = oidcClient.randomNonce()
  const codeVerifier = oidcClient.randomPKCECodeVerifier()
  const flow: Flow = { state, nonce, codeVerifier, returnTo: safeReturnTo(returnTo) }

  const token = await new SignJWT(flow)
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(FLOW_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${FLOW_TTL_SECONDS}s`)
    .sign(secretKey(payload.secret))

  const redirectUrl = oidcClient.buildAuthorizationUrl(client, {
    redirect_uri: oidc.redirectUri,
    // `organization:*` lists them all, but a provider that does not know a scope refuses.
    scope: `openid email profile${oidc.syncMemberships ? ' organization:*' : ''}`,
    state,
    nonce,
    code_challenge: await oidcClient.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
  })

  return {
    redirectUrl: redirectUrl.href,
    setCookie: authCookie(FLOW_COOKIE, token, FLOW_TTL_SECONDS),
  }
}

const readFlow = async (secret: string, token: string | undefined): Promise<Flow | null> => {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secretKey(secret), {
      audience: FLOW_AUDIENCE,
      algorithms: ['HS256'],
    })
    const { state, nonce, codeVerifier, returnTo } = payload
    if (
      typeof state !== 'string' ||
      typeof nonce !== 'string' ||
      typeof codeVerifier !== 'string' ||
      typeof returnTo !== 'string'
    ) {
      return null
    }
    return { state, nonce, codeVerifier, returnTo: safeReturnTo(returnTo) }
  } catch {
    return null
  }
}

/**
 * A first name, never the full one: a pseudo is public on every petition signed.
 * Only used when the sign-in creates the account.
 */
const pseudoFrom = (claims: Record<string, unknown>): string => {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
  const firstName = text(claims.given_name) || text(claims.name).split(/\s+/)[0] || 'Anonyme'
  return firstName.slice(0, MAX_PSEUDO_LENGTH)
}

/**
 * Finishes a sign-in: checks what the provider sent back, finds the account, opens the
 * session. The same steps as `consumeMagicLink()`, minus the pending action.
 */
export const completeLogin = async (
  req: PayloadRequest,
  search: string,
  flowCookieValue: string | undefined,
): Promise<LoginResult> => {
  const { payload } = req
  const params = new URLSearchParams(search)
  const flow = await readFlow(payload.secret, flowCookieValue)
  const returnTo = flow?.returnTo ?? DEFAULT_RETURN_TO

  const refuse = (error: LoginErrorCode, detail: string): LoginResult => {
    const message = `OIDC sign-in refused (${error}): ${detail}`
    if (error === 'provider') payload.logger.error(message)
    else payload.logger.warn(message)
    return { ok: false, error, returnTo }
  }

  const providerError = params.get('error')
  if (providerError) {
    return refuse(
      providerError === 'access_denied' ? 'access-denied' : 'provider',
      `provider returned ${providerError}: ${params.get('error_description') ?? 'no description'}`,
    )
  }

  if (!flow) return refuse('state', 'flow cookie missing, expired or invalid')
  if (params.get('state') !== flow.state) return refuse('state', 'state mismatch')

  try {
    const oidc = requireOidcConfig()
    const client = await getOidcClient()

    const callbackUrl = new URL(oidc.redirectUri)
    callbackUrl.search = params.toString()

    let tokens: Awaited<ReturnType<typeof oidcClient.authorizationCodeGrant>>
    try {
      tokens = await oidcClient.authorizationCodeGrant(client, callbackUrl, {
        pkceCodeVerifier: flow.codeVerifier,
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        idTokenExpected: true,
      })
    } catch (error) {
      return refuse('provider', error instanceof Error ? error.message : 'token exchange failed')
    }

    const claims = tokens.claims()!
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : ''
    if (!email) return refuse('email-missing', `no email claim for subject ${claims.sub}`)
    if (claims.email_verified !== true) {
      return refuse('email-unverified', `email not verified for subject ${claims.sub}`)
    }
    if (!hasRequiredRole(tokens.access_token, oidc)) {
      return refuse('access-denied', `role ${oidc.requiredRole} missing for subject ${claims.sub}`)
    }

    const account = await findOrCreateOidcAccount(req, {
      issuer: claims.iss,
      subject: claims.sub,
      email,
      pseudo: pseudoFrom(claims),
    })
    if (!account) {
      return refuse('email-conflict', `email linked to another identity (subject ${claims.sub})`)
    }

    if (oidc.syncMemberships) {
      await syncOidcMemberships(payload, account.id, organizationAliases(tokens.access_token))
    }

    const sessionToken = await createAccountSession(req, account.id, 'oidc', {
      lifetime: OIDC_SESSION_TTL_SECONDS,
      oidc: {
        oidcSid: typeof claims.sid === 'string' ? claims.sid : null,
        ...(await oidcSessionData(tokens, payload.secret)),
      },
    })
    return { ok: true, returnTo, sessionToken }
  } catch (error) {
    return refuse('provider', error instanceof Error ? error.message : 'unexpected error')
  }
}
