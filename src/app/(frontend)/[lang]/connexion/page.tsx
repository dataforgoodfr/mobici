import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { DEFAULT_LOGIN_ERROR, LOGIN_ERROR_MESSAGES } from '@/components/auth/login-errors'
import { LoginPanel } from '@/components/auth/login-panel'
import { buttonVariants } from '@/components/ui/button'
import { getAccount } from '@/lib/auth/account'
import { getAuthConfig } from '@/lib/auth/config'
import { dashboardPath, oidcLoginPath } from '@/lib/auth/loginPaths'
import type { LoginErrorCode } from '@/lib/auth/oidcLogin'
import { isLocale } from '@/lib/locale'
import config from '@payload-config'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Connexion', robots: { index: false } }

const isLoginErrorCode = (value: unknown): value is LoginErrorCode =>
  typeof value === 'string' && Object.hasOwn(LOGIN_ERROR_MESSAGES, value)

/**
 * The sign-in page of the whole site: there is one account per person. `?next=dashboard`
 * lands there afterwards, instead of on the home page.
 *
 * Must never go to the provider by itself: a refused sign-in lands here, and would loop.
 */
export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>
}) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()

  const { oidc, dashboardRequiresOidc } = getAuthConfig()
  const { error, next } = await searchParams
  const toDashboard = next === 'dashboard'
  const magicLink = !(toDashboard && dashboardRequiresOidc)
  // Signed in, but not in the way the dashboard asks for.
  const account = magicLink ? null : await getAccount(await getPayload({ config }), await headers())

  return (
    <main className="mx-auto max-w-[520px] px-6 py-[var(--section-y)]">
      <Card className="flex flex-col gap-6 p-8">
        <Display as="h1" className="text-[2rem]">
          Se connecter
        </Display>
        {error && (
          <p role="alert" className="m-0 font-semibold text-destructive">
            {isLoginErrorCode(error) ? LOGIN_ERROR_MESSAGES[error] : DEFAULT_LOGIN_ERROR}
          </p>
        )}
        {account && (
          <p className="m-0 font-medium">
            Tu es connecté·e en tant que{' '}
            <b className="break-words">
              {account.pseudo} ({account.email})
            </b>
            . Le tableau de bord demande une connexion par SSO, qui remplacera celle-ci.
          </p>
        )}
        {oidc && (
          // A plain anchor, not `Link`: the target is an API route that sets cookies, so no prefetch.
          // `!`: the global `a` colour is not in a layer, so it beats the button's.
          <a
            href={oidcLoginPath(toDashboard ? dashboardPath(lang) : `/${lang}`)}
            className={buttonVariants({ size: 'lg', full: true, className: 'text-white!' })}
          >
            Se connecter par SSO
          </a>
        )}
        {oidc && magicLink && (
          <p className="m-0 text-center text-sm font-semibold text-gray">ou par email</p>
        )}
        {magicLink && <LoginPanel lang={lang} dashboard={toDashboard} />}
      </Card>
    </main>
  )
}
