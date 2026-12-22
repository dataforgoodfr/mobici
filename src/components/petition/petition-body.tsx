import Image from 'next/image'

import { Card } from '@/components/brand/card'
import { Display } from '@/components/brand/display'
import { Pill } from '@/components/brand/pill'
import { RichText } from '@/components/brand/rich-text'
import { Sticker } from '@/components/brand/sticker'
import { SignModal, type SigningState } from '@/components/petition/sign-modal'
import { Button } from '@/components/ui/button'
import type { CampaignDetail } from '@/lib/campaigns'
import { formatCount } from '@/lib/format'
import type { Locale } from '@/lib/locale'
import { cn } from '@/lib/utils'

/** Worded per case: never « on est déjà 0 », never asks a signer to join. */
function ctaTitle(count: number, hasSigned: boolean, lang: Locale) {
  const [statement, call] = hasSigned
    ? [`On est déjà ${formatCount(count, lang)}.`, "Merci d'en faire partie."]
    : count === 0
      ? ["Personne n'a encore signé.", 'Lance le mouvement.']
      : count === 1
        ? ['Une personne a signé.', 'Rejoins-la.']
        : [`On est déjà ${formatCount(count, lang)}.`, 'Et toi\u00a0?']

  return (
    <>
      {statement} <span className="whitespace-nowrap text-accent">{call}</span>
    </>
  )
}

/**
 * The petition-only part of the campaign page: the text being signed, recent
 * signatures, the tiers list, and the bottom CTA. Mirrors
 * `interpellation/interpellation-body.tsx` so the route's two branches stay
 * symmetrical.
 */
export function PetitionBody({
  campaign,
  lang,
  signing,
}: {
  campaign: Extract<CampaignDetail, { type: 'petition' }>
  lang: Locale
  signing: SigningState
}) {
  return (
    <>
      {signing.hasSigned && (
        <section className="mx-auto max-w-[var(--container-max)] px-6 pt-6">
          <Card className="flex flex-wrap items-center gap-4 border-accent p-[var(--pad)]">
            <Sticker tone="accent" rotate={-4}>
              c&apos;est signé
            </Sticker>
            <div>
              <div className="text-base font-extrabold text-ink">Merci, ta signature compte.</div>
              <p className="m-0 text-sm text-gray">
                Le plus utile maintenant&nbsp;: en parler autour de toi.
              </p>
            </div>
          </Card>
        </section>
      )}

      <section className="mx-auto grid max-w-[var(--container-max)] gap-[var(--gap)] px-6 pt-13.5 min-[860px]:grid-cols-[var(--petition-columns)]">
        <Card className="p-[var(--pad)]">
          <Display as="h2" className="mb-2.5 text-2xl">
            Le texte qu&apos;on signe
          </Display>
          <RichText data={campaign.text} className="text-gray" />

          {campaign.recentSignatures.length > 0 && (
            <div className="mt-6 border-t border-ink-12 pt-5">
              <div className="mb-3 text-sm font-extrabold text-ink">Dernières signatures</div>
              <ul className="flex flex-col gap-3">
                {campaign.recentSignatures.map((signature, index) => (
                  <li key={index} className="text-base leading-5 text-ink">
                    <span className="font-bold">{signature.pseudo}</span>
                    {signature.city && <> · {signature.city}</>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card className="self-start p-[var(--pad)]">
          <Display as="h2" className="mb-2.5 text-2xl">
            Nos paliers
          </Display>
          <p className="m-0 mb-3 text-base text-ink">
            Chaque seuil débloque une nouvelle étape de la lutte.
          </p>
          <div className="flex flex-col">
            {campaign.tiers.map((tier, index) => {
              const reached = campaign.count >= tier.threshold
              const active = campaign.nextTier?.threshold === tier.threshold
              return (
                <div
                  key={tier.threshold}
                  className={cn(
                    'flex items-center gap-3 py-3',
                    index < campaign.tiers.length - 1 && 'border-b border-ink-12',
                  )}
                >
                  <span className="grid size-7.5 shrink-0 place-items-center rounded-full bg-accent text-xs font-extrabold text-white">
                    {reached ? '✓' : index + 1}
                  </span>
                  <div className="flex-1">
                    <div className="text-base font-extrabold text-ink">
                      {formatCount(tier.threshold, lang)} signatures
                    </div>
                    <div className="text-[0.8rem] text-gray">{tier.label}</div>
                  </div>
                  {/* A status, not a campaign accent: `ok`, like `StatusBadge`. */}
                  {active ? (
                    <Pill className="bg-ok text-white">en cours</Pill>
                  ) : (
                    reached && <Pill tone="soft">atteint</Pill>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      </section>

      {/* `clip`, not `hidden`: the hands overflow sideways but must still
          hang down into the footer's margin. */}
      <div className="overflow-x-clip">
        <section className="relative mx-auto grid max-w-[var(--container-max)] gap-[var(--gap)] px-6 pt-[var(--gap)] min-[860px]:grid-cols-[var(--petition-columns)]">
          <Card className="px-[var(--pad)] py-9 text-center">
            <Display as="h2" className="text-2xl">
              {ctaTitle(campaign.count, signing.hasSigned, lang)}
            </Display>
            {signing.hasSigned ? (
              <Button variant="outline" size="lg" className="mt-5" disabled>
                ✓ Tu as signé — merci&nbsp;!
              </Button>
            ) : (
              <SignModal
                petitionId={campaign.id}
                petitionTitle={campaign.title}
                additionalFields={campaign.additionalFields}
                citizen={signing.citizen}
                lang={lang}
                trigger={{
                  variant: 'primary',
                  className: 'mt-5',
                  children: 'Je signe la pétition',
                }}
              />
            )}
          </Card>

          {/* Cropped at the footer's top edge, its `mt-[var(--section-y)]`
              below this section. Hidden where it would cover the card. */}
          <div
            aria-hidden
            className="pointer-events-none absolute right-[-169px] bottom-[calc(-1*var(--section-y))] hidden h-[325px] w-[605px] overflow-hidden min-[1180px]:block"
          >
            <Image src="/petition-hands.svg" alt="" width={605} height={400} />
          </div>
        </section>
      </div>
    </>
  )
}
