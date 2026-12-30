import type { ComponentProps, ElementType } from 'react'

import { cn } from '@/lib/utils'

/** Uppercase heading. `h2` size by default; pass `text-h1`… in `className` for another. */
export function Display({
  as: Tag = 'h2',
  className,
  ...props
}: ComponentProps<'h2'> & { as?: ElementType }) {
  return (
    <Tag
      className={cn('text-h2 font-extrabold text-ink uppercase [text-wrap:pretty]', className)}
      {...props}
    />
  )
}
