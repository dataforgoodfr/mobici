import { headers } from 'next/headers'
import Link from 'next/link'
import { getPayload } from 'payload'

import { AccountMenu } from '@/components/auth/account-menu'
import { LoginModal } from '@/components/auth/login-modal'
import { Logo } from '@/components/brand/logo'
import { getAccount, toAccountIdentity } from '@/lib/auth/account'
import { CampaignerMenu } from '@/components/auth/campaigner-menu'
import { getCampaignerAuthConfig } from '@/lib/campaignerAuthConfig'
import { getCampaigner } from '@/lib/campaignerSession'
import type { Locale } from '@/lib/locale'
import { cn } from '@/lib/utils'
import config from '@payload-config'

/**
 * Server component — reads the account session (if any) on every render, so
 * the post-login `router.refresh()` in `LoginModal`/`AccountMenu` actually
 * reflects the newly-set cookie. Keep it server-side: a client-side TopNav
 * holding account state in `useState` would not pick up a cookie set by a
 * `fetch` response without extra plumbing this project doesn't build.
 */
export async function TopNav({ lang }: { lang: Locale }) {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const account = await getAccount(payload, requestHeaders)
  const campaigner =
    !account && getCampaignerAuthConfig().method === 'oidc'
      ? await getCampaigner(payload, requestHeaders)
      : null

  return (
    <header className="sticky top-0 z-40 border-b-4 border-ink bg-paper">
      <div className="mx-auto flex max-w-[var(--container-max)] items-end gap-3 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6.5">
        <Logo lang={lang} />
        <div className="flex-1" />
        <nav className="flex items-center gap-1.5">
          <Link
            href={`/${lang}`}
            className={cn(
              'hidden rounded-full px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-ink-12 sm:block',
            )}
          >
            Mobilisations
          </Link>
          {account ? (
            <AccountMenu account={toAccountIdentity(account)} />
          ) : campaigner ? (
            <CampaignerMenu campaigner={campaigner} lang={lang} />
          ) : (
            <LoginModal lang={lang} />
          )}
        </nav>
      </div>
    </header>
  )
}
