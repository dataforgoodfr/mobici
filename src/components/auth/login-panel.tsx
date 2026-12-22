'use client'

import { useState } from 'react'

import { LinkSent, LoginForm } from '@/components/auth/login-form'
import type { Locale } from '@/lib/locale'

/** The magic-link form on a page of its own, replaced by « check your mail » once sent. */
export function LoginPanel({ lang, dashboard }: { lang: Locale; dashboard: boolean }) {
  const [sentTo, setSentTo] = useState<string | null>(null)

  return sentTo === null ? (
    <LoginForm lang={lang} dashboard={dashboard} onSent={setSentTo} />
  ) : (
    <LinkSent email={sentTo} />
  )
}
