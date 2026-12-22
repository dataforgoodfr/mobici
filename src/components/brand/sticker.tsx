import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

const TONES = {
  accent:
    'rounded-full border-[length:var(--bd-w)] border-ink bg-accent px-3.5 py-1.5 text-sm tracking-wide uppercase text-white shadow-[var(--shadow-sm)]',
  plain: 'rounded-[var(--radius)] bg-ink px-5 py-2 text-h4 text-white',
} as const

export function Sticker({
  children,
  tone = 'accent',
  rotate = -4,
  className,
}: {
  children: ReactNode
  tone?: keyof typeof TONES
  rotate?: number
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-block font-extrabold whitespace-nowrap',
        TONES[tone],
        'leading-none',
        className,
      )}
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      {children}
    </span>
  )
}
