import { Display } from '@/components/brand/display'
import { OrganizationMark } from '@/components/brand/organization-mark'
import type { OrganizationSummary } from '@/lib/organizations'

export function OrganizationHeader({ organization }: { organization: OrganizationSummary }) {
  return (
    <section className="mx-auto max-w-[var(--container-max)] px-6 pt-8">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        {organization.logoUrl && (
          <OrganizationMark organization={organization} className="h-16 max-w-60" />
        )}
        <Display as="h1" className="wrap-anywhere">
          {organization.name}
        </Display>
      </div>
      {organization.description && (
        <p className="mt-4 max-w-[640px] text-base leading-relaxed text-gray">
          {organization.description}
        </p>
      )}
    </section>
  )
}
