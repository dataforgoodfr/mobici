import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createLocalReq, getPayload } from 'payload'

import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { Button } from '@/components/ui/button'
import type { Locale } from '@/lib/locale'
import { deadLinkRedirect, isRequestingBrowser, peekMagicLink } from '@/lib/auth/magicLink'
import config from '@payload-config'

export const dynamic = 'force-dynamic'

// The token is in this page's URL: keep it out of search engines, and out of
// the `Referer` of any link to another site.
export const metadata: Metadata = {
  title: 'Confirmer',
  robots: { index: false },
  referrer: 'same-origin',
}

const FORM_ID = 'confirm-magic-link'

/**
 * Redeems on load only in the browser that requested the link. Mail scanners open
 * every link, some run scripts, and would burn it before the citizen clicks.
 */
export default async function ConfirmMagicLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: Locale }>
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { lang } = await params
  const { token } = await searchParams
  const req = await createLocalReq({}, await getPayload({ config }))

  const link = typeof token === 'string' && token ? await peekMagicLink(req, token) : null
  if (!link) redirect(await deadLinkRedirect(req, token, lang))
  const autoSubmit = isRequestingBrowser(await headers(), token as string)

  return (
    <main className="mx-auto max-w-[520px] px-6 py-[var(--section-y)]">
      <Card className="px-6 py-8 text-center shadow-[var(--shadow)] sm:px-8">
        <Display as="h1" className="text-[2rem]">
          {link.title}
        </Display>
        <p className="mt-4 mb-0 font-medium text-gray">
          Tu vas te connecter en tant que <b className="break-words text-ink">{link.maskedEmail}</b>
        </p>
        <form id={FORM_ID} method="post" action="/api/accounts/magic-link/verify" className="mt-7">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="lang" value={lang} />
          <Button type="submit" size="lg" full>
            Confirmer
          </Button>
        </form>
        <p className="mt-5 mb-0 text-sm font-medium text-gray">
          Ce n&apos;est pas ton adresse&nbsp;? Ferme cette page.
        </p>
      </Card>
      {/* A second click would cancel the first POST and lose its cookie. Inline
          rather than a React handler, so it already holds before hydration. */}
      <script
        dangerouslySetInnerHTML={{
          __html: `(function(){var sent=false,form=document.getElementById('${FORM_ID}');form.addEventListener('submit',function(e){if(sent)e.preventDefault();sent=true});${autoSubmit ? 'form.requestSubmit()' : ''}})()`,
        }}
      />
    </main>
  )
}
