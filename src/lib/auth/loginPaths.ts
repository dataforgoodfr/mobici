import { isLocale, type Locale } from '@/lib/locale'

export const dashboardPath = (lang: Locale, organizationSlug?: string): string =>
  `/${lang}/dashboard${organizationSlug ? `/${organizationSlug}` : ''}`

const segments = (path: string): string[] => path.split(/[/?#]/)

export const langOf = (path: string): Locale => {
  const lang = segments(path)[1] ?? ''
  return isLocale(lang) ? lang : 'fr'
}

/** The sign-in page, for someone on their way to `returnTo`. */
export const loginPath = (returnTo: string, error?: string): string => {
  const params = new URLSearchParams()
  if (segments(returnTo)[2] === 'dashboard') params.set('next', 'dashboard')
  if (error) params.set('error', error)
  const query = params.toString()
  return `/${langOf(returnTo)}/connexion${query ? `?${query}` : ''}`
}

/** Straight to the identity provider, and back to `returnTo`. */
export const oidcLoginPath = (returnTo: string): string =>
  `/api/accounts/oidc/authorize?returnTo=${encodeURIComponent(returnTo)}`
