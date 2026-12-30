import Image from 'next/image'
import Link from 'next/link'
import { getPayload } from 'payload'

import type { Locale } from '@/lib/locale'
import { listFooterPages } from '@/lib/pages'
import config from '@payload-config'

export async function Footer({ lang }: { lang: Locale }) {
  const pages = await listFooterPages(await getPayload({ config }), lang)

  return (
    // The petition page's hands hang down to this margin's edge (`petition-body.tsx`).
    // `--accent`: the links' focus ring, unreadable here in an organization's dark colour.
    <footer className="mt-[var(--section-y)] bg-ink text-paper [--accent:var(--paper)]">
      <div className="mx-auto max-w-[var(--container-max)] px-6 py-11.5">
        <div className="flex items-center gap-7">
          <Image src="/logo-mini.svg" alt="mobici" width={61} height={51} className="shrink-0" />
          <p className="text-base leading-snug font-semibold">
            On rassemble les citoyen·nes autour des causes qui comptent.{' '}
            <span className="sm:block">Une voix, ça compte. Des milliers, ça pèse.</span>
          </p>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 text-sm">
          {pages.length > 0 && (
            <nav aria-label="Pied de page" className="flex flex-wrap gap-x-5 gap-y-2">
              {pages.map((page) => (
                <Link
                  key={page.id}
                  href={`/${lang}/pages/${page.slug}`}
                  className="hover:underline"
                >
                  {page.title}
                </Link>
              ))}
            </nav>
          )}
          <p className="flex flex-wrap items-center text-xs">
            mobici {new Date().getFullYear()} - un projet développé par
            {/* Negative margins: the file has wide empty borders. */}
            <a href="https://dataforgood.fr" className="-my-4 -mr-2">
              <Image
                src="/data-for-good.png"
                alt="Data For Good"
                width={174}
                height={62}
                unoptimized
              />
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
