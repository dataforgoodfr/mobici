import type { CampaignStatus } from '@/fields/campaign'

const STATUS_LABEL: Record<CampaignStatus, { label: string; dot: string }> = {
  draft: { label: 'Brouillon', dot: 'var(--gray)' },
  upcoming: { label: 'À venir', dot: 'var(--yellow)' },
  active: { label: 'En cours', dot: 'var(--ok)' },
  archived: { label: 'Archivé', dot: 'var(--gray)' },
}

export function StatusBadge({ status }: { status: CampaignStatus }) {
  const { label, dot } = STATUS_LABEL[status]

  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
      <span aria-hidden className="size-2.5 rounded-full" style={{ background: dot }} />
      {label}
    </span>
  )
}
