'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

export function DeleteDraftButton({ id, title }: { id: number; title: string }) {
  const router = useRouter()
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')

  const remove = async () => {
    setIsBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/interpellations/${id}/draft`, { method: 'DELETE' })
      if (response.ok) return router.refresh()
      const body = await response.json()
      setError(typeof body.error === 'string' ? body.error : 'La suppression a échoué.')
    } catch {
      setError('La suppression a échoué. Vérifiez votre connexion et réessayez.')
    }
    setIsBusy(false)
  }

  return (
    <Dialog>
      <DialogTrigger
        aria-label={`Supprimer ${title}`}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
      >
        Supprimer
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Supprimer ce brouillon ?</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p className="m-0">
            « {title} » sera supprimé avec ses élu·es. Cette action est définitive.
          </p>
          <p role="alert" className="mt-3 mb-0 font-bold text-destructive">
            {error}
          </p>
        </DialogBody>
        <DialogFooter>
          <DialogClose className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Annuler
          </DialogClose>
          <Button size="sm" disabled={isBusy} onClick={remove}>
            Supprimer définitivement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
