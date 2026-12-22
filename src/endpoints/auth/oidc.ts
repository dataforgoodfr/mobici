import { parseCookies, type Endpoint, type PayloadRequest } from 'payload'

import { getAuthConfig } from '@/lib/auth/config'
import { loginPath } from '@/lib/auth/loginPaths'
import { backchannelLogout } from '@/lib/auth/oidcBackchannel'
import {
  clearFlowCookie,
  completeLogin,
  FLOW_COOKIE,
  safeReturnTo,
  startLogin,
} from '@/lib/auth/oidcLogin'
import { OIDC_SESSION_TTL_SECONDS } from '@/lib/auth/oidcSession'
import { accountSessionCookie, revokePreviousSession } from '@/lib/auth/session'

type Handler = (req: PayloadRequest) => Promise<Response>

const redirect = (location: string, cookies: string[]): Response => {
  const headers = new Headers({ Location: location })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 302, headers })
}

const readFormParam = async (req: PayloadRequest, name: string): Promise<string | null> => {
  try {
    return new URLSearchParams((await req.text?.()) ?? '').get(name)
  } catch {
    return null
  }
}

const authorize: Handler = async (req) => {
  const returnTo = new URL(req.url ?? '', 'http://localhost').searchParams.get('returnTo')
  try {
    const { redirectUrl, setCookie } = await startLogin(req.payload, returnTo)
    return redirect(redirectUrl, [setCookie])
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown error'
    req.payload.logger.error(`OIDC sign-in could not start: ${detail}`)
    return redirect(loginPath(safeReturnTo(returnTo), 'provider'), [])
  }
}

const callback: Handler = async (req) => {
  const { search } = new URL(req.url ?? '', 'http://localhost')
  const result = await completeLogin(req, search, parseCookies(req.headers).get(FLOW_COOKIE))
  if (!result.ok) {
    return redirect(loginPath(result.returnTo, result.error), [clearFlowCookie()])
  }

  await revokePreviousSession(req)
  return redirect(result.returnTo, [
    clearFlowCookie(),
    accountSessionCookie(result.sessionToken, OIDC_SESSION_TTL_SECONDS),
  ])
}

const backchannel: Handler = async (req) => {
  const logoutToken = await readFormParam(req, 'logout_token')
  const ok = logoutToken ? await backchannelLogout(req.payload, logoutToken) : false
  return new Response(null, { status: ok ? 200 : 400, headers: { 'Cache-Control': 'no-store' } })
}

/** 404 on an installation without an identity provider. */
const whenConfigured =
  (handler: Handler): Handler =>
  async (req) =>
    getAuthConfig().oidc ? handler(req) : new Response(null, { status: 404 })

export const oidcEndpoints: Endpoint[] = [
  { path: '/oidc/authorize', method: 'get', handler: whenConfigured(authorize) },
  { path: '/oidc/callback', method: 'get', handler: whenConfigured(callback) },
  { path: '/oidc/backchannel-logout', method: 'post', handler: whenConfigured(backchannel) },
]
