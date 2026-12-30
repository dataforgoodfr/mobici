'use client'

import { ImageUp } from 'lucide-react'
import Image from 'next/image'
import { useState } from 'react'

import { FieldError } from '@/components/dashboard/field'
import { Button } from '@/components/ui/button'
import { MAX_PHOTO_BYTES } from '@/lib/limits'
import { cn } from '@/lib/utils'

/** `file` is one picked here and not sent yet, `url` shows it or the saved one. */
export type Photo = { url?: string; file?: File }

export function PhotoField({
  photo,
  onChange,
  error,
}: {
  photo: Photo
  onChange: (photo: Photo) => void
  error?: string
}) {
  const [isOver, setIsOver] = useState(false)
  const [tooBig, setTooBig] = useState(false)
  const shownError = tooBig ? 'Le visuel dépasse 5 Mo.' : error

  const pick = (file: File | undefined) => {
    if (!file) return
    setTooBig(file.size > MAX_PHOTO_BYTES)
    if (file.size <= MAX_PHOTO_BYTES) onChange({ file, url: URL.createObjectURL(file) })
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        onDragOver={(event) => {
          event.preventDefault()
          setIsOver(true)
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setIsOver(false)
          pick(event.dataTransfer.files[0])
        }}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-2 rounded-[var(--radius)] border-[length:var(--bd-w)] border-dashed border-ink p-6 text-center text-sm font-semibold focus-within:outline-2 focus-within:outline-accent hover:bg-ink-12',
          isOver && 'bg-ink-12',
        )}
      >
        {photo.url ? (
          <Image
            src={photo.url}
            alt="Visuel actuel"
            width={400}
            height={250}
            className="aspect-[16/10] w-full max-w-100 rounded-[var(--radius-sm)] object-cover"
          />
        ) : (
          <ImageUp size={28} aria-hidden />
        )}
        {photo.url
          ? 'Glissez-déposez un autre visuel ici ou cliquez pour le remplacer'
          : "Glissez-déposez un visuel ici ou cliquez pour l'importer"}
        <span className="text-xs text-gray">JPG, PNG ou WebP, 5 Mo maximum, format paysage</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-invalid={Boolean(shownError)}
          aria-describedby="photo-error"
          className="sr-only"
          onChange={(event) => {
            pick(event.target.files?.[0])
            // So that picking the same file again still counts as a change.
            event.target.value = ''
          }}
        />
      </label>
      <FieldError id="photo-error">{shownError}</FieldError>
      {photo.url && (
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => {
            setTooBig(false)
            onChange({})
          }}
        >
          Retirer le visuel
        </Button>
      )}
    </div>
  )
}
