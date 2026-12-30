import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** To spread on the control, whatever it is: a `<label>` alone cannot name a rich text editor. */
export type FieldControlProps = {
  id: string
  'aria-labelledby': string
  'aria-describedby': string | undefined
  'aria-invalid': boolean
}

/** Label, help, character counter and error around one control of the campaign form. */
export function Field({
  id,
  label,
  optional,
  help,
  error,
  length = 0,
  max,
  children,
}: {
  id: string
  label: string
  optional?: boolean
  help?: string
  error?: string
  length?: number
  max?: number
  children: (props: FieldControlProps) => ReactNode
}) {
  const describedBy = [help && `${id}-help`, max && `${id}-count`, error && `${id}-error`]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label id={`${id}-label`} htmlFor={id} className="text-sm font-extrabold">
        {label}
        {optional && <span className="font-semibold text-gray"> (optionnel)</span>}
      </label>
      {children({
        id,
        'aria-labelledby': `${id}-label`,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': Boolean(error),
      })}
      {(help || max) && (
        <div className="flex justify-between gap-4 text-xs font-semibold text-gray">
          <span id={`${id}-help`}>{help}</span>
          {max && (
            <span
              id={`${id}-count`}
              className={cn('whitespace-nowrap', length > max && 'text-destructive')}
            >
              {length}/{max}
            </span>
          )}
        </div>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  )
}

export function FieldError({ id, children }: { id?: string; children?: string }) {
  if (!children) return null
  return (
    <p id={id} className="m-0 text-sm font-bold text-destructive">
      {children}
    </p>
  )
}
