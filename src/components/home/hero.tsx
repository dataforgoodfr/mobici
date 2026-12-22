import Image from 'next/image'

import { Display } from '@/components/brand/display'
import { Sticker } from '@/components/brand/sticker'
import { Button } from '@/components/ui/button'
import { formatCount } from '@/lib/format'
import type { Locale } from '@/lib/locale'
import { cn } from '@/lib/utils'

/** Speech bubble: a disc whose bottom-left corner stays square. */
function StatBubble({
  count,
  label,
  className,
}: {
  count: string
  label: string
  className: string
}) {
  return (
    <div
      className={cn(
        'flex aspect-square w-[40%] flex-col justify-end rounded-full rounded-bl-none pr-1 pb-[4.3%] pl-[3.1%] font-extrabold text-white',
        className,
      )}
    >
      {/* « 12 345 » at full size would run out of the disc. */}
      <div
        className={cn(
          count.length > 4
            ? 'text-[clamp(1.25rem,6vw,2.25rem)]'
            : 'text-[clamp(2rem,10vw,3.75rem)]',
          'leading-none', // last: a font size resets it in `cn()`
        )}
      >
        {count}
      </div>
      <div className="max-w-36 text-[0.7rem] leading-none sm:text-base sm:leading-none">
        {label}
      </div>
    </div>
  )
}

export function Hero({
  interpellationCount,
  signatureCount,
  lang,
}: {
  interpellationCount: number
  signatureCount: number
  lang: Locale
}) {
  return (
    <section className="overflow-hidden">
      <div className="mx-auto grid max-w-[var(--container-max)] gap-x-6 px-6 lg:grid-cols-[minmax(0,1fr)_470px]">
        <div className="flex flex-col items-start justify-center gap-6 py-12">
          <Sticker tone="plain" rotate={-5.4}>
            Ta voix compte
          </Sticker>
          <Display as="h1" className="text-h1 text-violet max-xl:leading-[1.1]">
            Fais du bruit.
            <span className="mt-2.5 block text-orange">Change les règles.</span>
          </Display>
          <p className="m-0 max-w-[520px] text-h3">
            Interpelle tes élu·es, signe les pétitions qui comptent. mobici rassemble les causes
            portées par les assos — et compte chacune de tes actions.
          </p>
          <Button
            variant="outline"
            size="lg"
            className="shadow-[3px_3px_0_0_var(--ink)]"
            nativeButton={false}
            render={<a href="#liste-mob" />}
          >
            Voir les mobilisations
          </Button>
        </div>
        {/* Wider than its column on purpose: the last hand reaches past the page grid. */}
        <div className="mx-auto w-full max-w-[543px] self-end pt-7.5 lg:w-[543px] lg:max-w-none">
          <div className="flex items-start gap-[2.7%] pl-[19.2%]">
            <StatBubble
              count={formatCount(interpellationCount, lang)}
              label="Interpellations envoyées"
              className="mt-[7.6%] bg-violet"
            />
            <StatBubble
              count={formatCount(signatureCount, lang)}
              label="Signatures rassemblées"
              className="bg-orange"
            />
          </div>
          <Image
            src="/hero-hands.svg"
            alt=""
            width={543}
            height={368}
            priority
            className="relative -mt-[2.7%]"
          />
        </div>
      </div>
    </section>
  )
}
