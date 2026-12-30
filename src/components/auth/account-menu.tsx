'use client'

import Link from 'next/link'
import { useState } from 'react'

import { InitialsAvatar } from '@/components/brand/avatar'
import { Button } from '@/components/ui/button'
import type { AccountIdentity } from '@/lib/auth/account'

/** Signed-in counterpart to `LoginModal` in `TopNav`: avatar + display name + logout. */
export function AccountMenu({
  account,
  dashboardHref,
}: {
  account: AccountIdentity
  /** Turns the name into a link to the dashboard. */
  dashboardHref?: string
}) {
  const [loading, setLoading] = useState(false)

  const logout = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/accounts/session/logout', { method: 'POST' })
      const { redirectTo } = await response.json()
      if (redirectTo) window.location.assign(redirectTo)
      // Not `router.refresh()`: a form with unsaved changes would be lost without a question.
      else window.location.reload()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-2.5">
      {dashboardHref ? (
        <Link
          href={dashboardHref}
          className="flex items-center gap-2.5 text-sm font-extrabold text-ink hover:underline"
        >
          <span aria-hidden className="flex">
            <InitialsAvatar name={account.pseudo} size={30} />
          </span>
          <span className="max-sm:sr-only">{account.pseudo}</span>
        </Link>
      ) : (
        <>
          <InitialsAvatar name={account.pseudo} size={30} />
          <span className="hidden text-sm font-extrabold text-ink sm:inline">{account.pseudo}</span>
        </>
      )}
      <Button variant="ghost" size="sm" onClick={logout} disabled={loading}>
        Se déconnecter
      </Button>
    </div>
  )
}
