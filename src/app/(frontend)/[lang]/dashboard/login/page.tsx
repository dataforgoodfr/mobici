import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { DEFAULT_LOGIN_ERROR, LOGIN_ERROR_MESSAGES } from '@/components/dashboard/copy'
import { DashboardLoginForm } from '@/components/dashboard/dashboard-login-form'
import { buttonVariants } from '@/components/ui/button'
import { getAuthConfig } from '@/lib/auth/config'
import { oidcLoginPath, type LoginErrorCode } from '@/lib/auth/oidcLogin'
import { isLocale } from '@/lib/locale'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Connexion', robots: { index: false } }

const isLoginErrorCode = (value: unknown): value is LoginErrorCode =>
  typeof value === 'string' && Object.hasOwn(LOGIN_ERROR_MESSAGES, value)

/**
 * Must never go to the provider by itself: a refused sign-in lands here, and would loop.
 */
export default async function DashboardLoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>
  searchParams: Promise<{ error?: string | string[] }>
}) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()

  const { oidc, dashboardRequiresOidc } = getAuthConfig()
  const { error } = await searchParams

  return (
    <main className="mx-auto max-w-[520px] px-6 py-[var(--section-y)]">
      <Card className="flex flex-col gap-6 p-8">
        <Display as="h1" className="text-[2rem]">
          Connexion au tableau de bord
        </Display>
        {error && (
          <p role="alert" className="m-0 font-semibold text-destructive">
            {isLoginErrorCode(error) ? LOGIN_ERROR_MESSAGES[error] : DEFAULT_LOGIN_ERROR}
          </p>
        )}
        {oidc && (
          // A plain anchor, not `Link`: the target is an API route that sets cookies, so no prefetch.
          // `!`: the global `a` colour is not in a layer, so it beats the button's.
          <a
            href={oidcLoginPath(lang)}
            className={buttonVariants({ size: 'lg', full: true, className: 'text-white!' })}
          >
            Se connecter par SSO
          </a>
        )}
        {oidc && !dashboardRequiresOidc && (
          <p className="m-0 text-center text-sm font-semibold text-gray">ou par email</p>
        )}
        {!dashboardRequiresOidc && <DashboardLoginForm lang={lang} />}
      </Card>
    </main>
  )
}
