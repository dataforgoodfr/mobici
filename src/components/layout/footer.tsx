import Image from 'next/image'

export function Footer() {
  return (
    // The petition page's hands hang down to this margin's edge (`petition-body.tsx`).
    <footer className="mt-[var(--section-y)] bg-ink text-paper">
      <div className="mx-auto max-w-[var(--container-max)] px-6 py-11.5">
        <div className="flex items-center gap-7">
          <Image src="/logo-mini.svg" alt="mobibi" width={61} height={51} className="shrink-0" />
          <p className="text-base leading-snug font-semibold">
            On rassemble les citoyen·nes autour des causes qui comptent.{' '}
            <span className="sm:block">Une voix, ça compte. Des milliers, ça pèse.</span>
          </p>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 text-sm">
          <p>Mobilisations · Associations · Manifeste · RGPD · Mentions légales · Contact</p>
          <p className="flex flex-wrap items-center text-xs">
            mobibi {new Date().getFullYear()} - un projet développé par
            {/* Negative margins: the file has wide empty borders. */}
            <a href="https://dataforgood.fr" className="-my-4 -mr-2">
              <Image
                src="/data-for-good.png"
                alt="Data For Good"
                width={174}
                height={62}
                unoptimized
              />
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
