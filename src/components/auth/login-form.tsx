'use client'

import { useState } from 'react'

import { TextField } from '@/components/brand/text-field'
import { Button } from '@/components/ui/button'
import { MAX_PSEUDO_LENGTH } from '@/lib/limits'
import type { Locale } from '@/lib/locale'

/** Asks for a sign-in link. Shared by the header's modal and the sign-in page. */
export function LoginForm({
  lang,
  dashboard,
  autoFocus,
  onSent,
}: {
  lang: Locale
  /** Makes the link land on the dashboard. */
  dashboard?: boolean
  autoFocus?: boolean
  onSent: (email: string) => void
}) {
  const [email, setEmail] = useState('')
  const [pseudo, setPseudo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const submitForm = async () => {
    setError(null)
    setLoading(true)
    try {
      const response = await fetch('/api/accounts/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, pseudo, lang, dashboard }),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error ?? 'Une erreur est survenue.')
        return
      }
      onSent(email)
    } catch {
      setError('Une erreur est survenue. Réessaie.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        submitForm()
      }}
    >
      <TextField
        label="Email"
        type="email"
        required
        autoFocus={autoFocus}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="prenom@email.fr"
      />
      <TextField
        label="Pseudo"
        hint="Affiché publiquement"
        type="text"
        required
        maxLength={MAX_PSEUDO_LENGTH}
        value={pseudo}
        onChange={(event) => setPseudo(event.target.value)}
        placeholder="Comment tu veux qu'on t'appelle ?"
      />
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        full
        disabled={!email.includes('@') || !pseudo.trim() || loading}
      >
        Recevoir mon lien de connexion
      </Button>
    </form>
  )
}

export function LinkSent({ email }: { email: string }) {
  return (
    <div className="text-center">
      <div className="text-4xl">✉️</div>
      <p className="mx-auto mt-3 mb-0 max-w-80 text-[0.95rem] font-medium text-gray">
        On a envoyé un lien à <b className="text-ink">{email}</b>. Clique dessus pour te connecter —
        il est valable 30 minutes.
      </p>
    </div>
  )
}
