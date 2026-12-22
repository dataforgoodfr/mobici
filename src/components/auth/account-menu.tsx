'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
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
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  const logout = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/accounts/session/logout', { method: 'POST' })
      const { redirectTo } = await response.json()
      if (redirectTo) window.location.assign(redirectTo)
      else router.refresh()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-2.5">
      <InitialsAvatar name={account.pseudo} size={30} />
      {dashboardHref ? (
        <Link href={dashboardHref} className="text-sm font-extrabold text-ink hover:underline">
          {account.pseudo}
        </Link>
      ) : (
        <span className="hidden text-sm font-extrabold text-ink sm:inline">{account.pseudo}</span>
      )}
      <Button variant="ghost" size="sm" onClick={logout} disabled={loading}>
        Se déconnecter
      </Button>
    </div>
  )
}
