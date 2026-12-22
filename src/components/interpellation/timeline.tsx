import { Card } from '@/components/brand/card'
import type { TimelineStep } from '@/lib/campaigns'
import { cn } from '@/lib/utils'

/** « Où en est le combat » rail. Renders nothing when `steps` is empty. */
export function Timeline({ steps }: { steps: TimelineStep[] }) {
  if (steps.length === 0) return null

  return (
    <section className="mx-auto max-w-[var(--container-max)] px-6 pt-12">
      <h2 className="mb-2 text-xs font-extrabold tracking-[0.04em] uppercase">
        Où en est le combat
      </h2>
      <Card className="flex overflow-x-auto px-4 pt-4 pb-6">
        {steps.map((step, index) => (
          <div key={index} className="relative min-w-[150px] flex-1 px-2 text-center">
            <div className="h-5 text-[11px] font-extrabold tracking-[0.04em] text-accent uppercase">
              {step.state === 'current' && 'On en est là'}
            </div>
            <div className="relative grid h-11 place-items-center">
              {index > 0 && (
                <Rail className="right-1/2 left-[-0.5rem]" done={step.state !== 'upcoming'} />
              )}
              {index < steps.length - 1 && (
                <Rail className="right-[-0.5rem] left-1/2" done={step.state === 'done'} />
              )}
              {step.state === 'current' ? (
                <HandMarker />
              ) : (
                <span
                  className={cn(
                    'relative size-4.5 rounded-full border-[length:var(--bd-w)] border-accent',
                    step.state === 'done' ? 'bg-accent' : 'bg-card',
                  )}
                />
              )}
            </div>
            <div className="text-sm leading-tight font-extrabold">{step.label}</div>
            {step.dateLabel && (
              <div className="mt-1 text-xs font-semibold text-gray">{step.dateLabel}</div>
            )}
          </div>
        ))}
      </Card>
    </section>
  )
}

/** Half a segment, from a step's dot to the edge it shares with its neighbour. */
function Rail({ done, className }: { done: boolean; className: string }) {
  return (
    <div
      className={cn('absolute top-1/2 h-[3px] -translate-y-1/2', className, {
        'bg-accent': done,
        'bg-accent-soft': !done,
      })}
    />
  )
}

/** Inline, so that it takes the accent: an organization's colour replaces the violet. */
function HandMarker() {
  return (
    <svg
      width="39"
      height="33"
      viewBox="3 0 39 33"
      aria-hidden
      className="relative -translate-y-1.5 overflow-visible fill-white stroke-accent stroke-2 drop-shadow-[0_4px_2px_color-mix(in_srgb,var(--accent)_30%,transparent)]"
    >
      <path d="m5.53558 18.9841c1.03724 3.1412 3.79816 6.963 6.33012 9.495 1.266 1.2661 5.064 3.165 8.2289 3.165 3.165 0 6.33-.633 7.9974-1.8989 1.6673-1.2659 2.7631-2.4423 3.9888-4.5232 1.3865-2.354 3.4442-4.3444 5.7753-5.9715 2.3232-1.6216 1.6062-4.3984-1.3034-3.4312-.421.1399-4.431 1.266-4.4719 1.2932 2.1784-3.4052 3.3166-5.9123 4.8489-8.19184 1.0984-1.63402-.9676-4.61268-3.3495-2.53342l-.0686.05989c-1.9392 1.69259-3.4634 3.02293-5.4196 6.51937.9091-3.51065 1.0832-3.93129 2.7631-7.47969 1.6799-3.5484-2.5974-4.21701-3.801-1.72492-.4251.88015-1.5147 2.6585-4.1363 7.11881 0 0 .9027-4.41871 2.1105-7.07419 1.2077-2.65547-2.1864-4.110472-4.4824-1.21509-2.296 2.89539-4.7706 10.46878-6.3922 16.79988-1.6548-.407-2.9832-6.336-5.45313-6.7371-3.43446-.5577-4.44942 2.4401-3.16499 6.3299z" />
    </svg>
  )
}
