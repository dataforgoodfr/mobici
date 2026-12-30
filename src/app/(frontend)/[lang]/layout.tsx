import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { notFound } from 'next/navigation'
import React, { Suspense } from 'react'

import { Footer } from '@/components/layout/footer'
import { MagicLinkNotice } from '@/components/layout/magic-link-notice'
import { TopNav } from '@/components/layout/top-nav'
import { isLocale, PUBLIC_LOCALES } from '@/lib/locale'
import '../styles.css'

// `default` covers routes with no `title` of their own (only `/fr` today);
// `template` composes it for every route that sets one, e.g. an organization
// page setting `title: orgName` renders as "OrgName — mobici".
export const metadata: Metadata = {
  description: 'mobici — mobilisation citoyenne',
  title: {
    default: 'mobici — mobilisation citoyenne',
    template: '%s — mobici',
  },
}

export function generateStaticParams() {
  return PUBLIC_LOCALES.map((lang) => ({ lang }))
}

const sora = localFont({
  src: '../../../fonts/Sora.woff2',
  weight: '100 800',
  variable: '--font-sora',
})

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ lang: string }>
}) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()

  return (
    <html lang={lang} className={sora.variable}>
      <body>
        <div className="min-h-screen bg-paper text-ink">
          <TopNav lang={lang} />
          <Suspense>
            <MagicLinkNotice />
          </Suspense>
          {children}
          <Footer lang={lang} />
        </div>
      </body>
    </html>
  )
}
