import Image from 'next/image'
import Link from 'next/link'

import type { Locale } from '@/lib/locale'

export function Logo({ lang }: { lang: Locale }) {
  return (
    <Link href={`/${lang}`} aria-label="mobici — accueil" className="shrink-0">
      <Image src="/logo.svg" alt="" width={268} height={59} priority className="w-36 sm:w-67" />
    </Link>
  )
}
