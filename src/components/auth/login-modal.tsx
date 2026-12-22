'use client'

import { useState } from 'react'

import { LinkSent, LoginForm } from '@/components/auth/login-form'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import type { Locale } from '@/lib/locale'

/**
 * "Se connecter" — signup and login are the same flow. Magic link only: OIDC is
 * offered on the sign-in page (`[lang]/connexion/page.tsx`).
 *
 * Two steps: capture the email, wait for the link. There is no in-page "I
 * clicked it" step — the emailed link opens a « Confirmer » page
 * (`[lang]/connexion/confirmer/page.tsx`) whose form POST lands the
 * citizen back on the site already signed in via a full navigation, so this
 * modal has nothing to do once the link is sent. No cross-tab sync either:
 * closing the modal and interacting again after
 * clicking the link is enough for `TopNav` to pick up the new session.
 */
export function LoginModal({ lang }: { lang: Locale }) {
  const [sentTo, setSentTo] = useState<string | null>(null)

  return (
    <Dialog onOpenChange={(next) => !next && setSentTo(null)}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="font-bold" />}>
        Se connecter
      </DialogTrigger>
      <DialogContent>
        {sentTo === null ? (
          <>
            <DialogHeader>
              <DialogTitle>Se connecter</DialogTitle>
              <DialogDescription>
                Connexion et inscription, c&apos;est pareil : entre ton email, on t&apos;envoie un
                lien à cliquer. Première connexion&nbsp;? Ton compte se crée tout seul.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <LoginForm lang={lang} autoFocus onSent={setSentTo} />
              {/* No privacy policy page exists yet — plain text, not a dead link, until one does. */}
              <p className="mt-4 mb-0 text-[0.78rem] leading-normal font-medium text-gray">
                On ne partage jamais tes données avec des tiers, seule l&apos;association derrière
                la campagne à laquelle tu participes y a accès.
              </p>
            </DialogBody>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Regarde tes mails</DialogTitle>
            </DialogHeader>
            <DialogBody>
              <LinkSent email={sentTo} />
            </DialogBody>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
