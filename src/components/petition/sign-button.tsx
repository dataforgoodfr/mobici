'use client'

import { PencilLine } from 'lucide-react'
import type { ComponentProps } from 'react'

import { Button } from '@/components/ui/button'

/** Every signing button: the pencil icon, at the large size. */
export function SignButton({ children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button size="lg" {...props}>
      <PencilLine className="size-5" aria-hidden />
      {children}
    </Button>
  )
}
