'use client'

import { useState } from 'react'

import { LinkSent, LoginForm } from '@/components/auth/login-form'
import type { Locale } from '@/lib/locale'

export function DashboardLoginForm({ lang }: { lang: Locale }) {
  const [sentTo, setSentTo] = useState<string | null>(null)

  return sentTo === null ? (
    <LoginForm lang={lang} dashboard onSent={setSentTo} />
  ) : (
    <LinkSent email={sentTo} />
  )
}
