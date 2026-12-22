import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Without this, `text-h1` is taken for a colour and dropped next to `text-ink`.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['h1', 'h2', 'h3', 'h4'] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
