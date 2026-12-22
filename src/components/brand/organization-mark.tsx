import Image from 'next/image'

import type { OrganizationSummary } from '@/lib/organizations'
import { cn } from '@/lib/utils'

/** The organization's logo, uncropped, or its name when it has none. Size it with `className`. */
export function OrganizationMark({
  organization,
  className,
}: {
  organization: OrganizationSummary
  className?: string
}) {
  if (!organization.logoUrl) {
    return <span className="text-sm font-bold text-ink">{organization.name}</span>
  }

  return (
    <Image
      src={organization.logoUrl}
      alt={organization.name}
      width={320}
      height={120}
      className={cn('w-auto object-contain', className)}
    />
  )
}
