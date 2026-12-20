'use client'

import { X } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

// A `Map`, not an object: the key comes from the URL, and `__proto__` must miss.
const MESSAGES = new Map([
  ['expired', "Ce lien n'est plus valide. Recommence pour en recevoir un nouveau."],
  // Neither « start again » nor « it was recorded »: the first click may have ended in `closed`.
  ['used', 'Ce lien a déjà été utilisé.'],
  ['closed', "Cette campagne n'est pas ouverte, ta participation n'a pas été enregistrée."],
  [
    'gone',
    "La personne à interpeller ne fait plus partie de la campagne, ta participation n'a pas été enregistrée.",
  ],
  [
    'admin',
    "Ton lien a bien été pris en compte, mais tu es connecté·e à l'admin : le site public ne t'affiche pas comme citoyen·ne. Reconnecte-toi depuis une fenêtre privée pour le voir.",
  ],
])

/** Says why a magic link did not do what it promised, or did it unseen (`?magicLink=…`). */
export function MagicLinkNotice() {
  const pathname = usePathname()
  // Keyed: the layout survives navigation, the message must not follow to another page.
  return <Notice key={pathname} pathname={pathname} />
}

function Notice({ pathname }: { pathname: string }) {
  const params = useSearchParams()
  const router = useRouter()
  // Read once: the flag is stripped from the URL below, the message must stay.
  const [message, setMessage] = useState(() => MESSAGES.get(params.get('magicLink') ?? ''))

  // So a reload or a shared link does not show it again.
  useEffect(() => {
    // The flag is the only parameter the redirect adds, so the bare path is the clean URL.
    if (params.has('magicLink')) router.replace(pathname, { scroll: false })
  }, [params, pathname, router])

  if (!message) return null

  return (
    <div
      role="alert"
      className="border-b-[length:var(--bd-w)] border-ink bg-yellow text-sm font-extrabold"
    >
      <div className="mx-auto flex max-w-[var(--container-max)] items-center justify-between gap-4 px-6 py-3">
        <p>{message}</p>
        <button
          type="button"
          aria-label="Fermer"
          onClick={() => setMessage('')}
          className="cursor-pointer rounded-full p-1 hover:bg-ink-12"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  )
}
