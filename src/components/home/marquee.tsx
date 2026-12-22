/**
 * Cause words are hardcoded, same as the design handoff (`app/Home.jsx`) — no
 * collection backs them; revisit if a cause taxonomy is ever needed.
 */
const CAUSES = [
  'Sans pesticides',
  'Air pur',
  'Bien-être animal',
  'Climat',
  'Eau potable',
  'Biodiversité',
  'Justice sociale',
]

const DOTS = [
  'bg-yellow',
  'bg-green',
  'bg-pink',
  'bg-lavender',
  'bg-green',
  'bg-orange',
  'bg-violet',
]

export function Marquee() {
  const row = [...CAUSES, ...CAUSES]

  return (
    <div className="overflow-hidden border-y-4 border-ink">
      <div className="marquee-track flex gap-0 py-5.5 whitespace-nowrap">
        {row.map((word, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-5.5 px-5.5 text-h4 font-extrabold text-ink uppercase"
          >
            {word}
            <span aria-hidden className={`size-2.5 rounded-full ${DOTS[i % DOTS.length]}`} />
          </span>
        ))}
      </div>
    </div>
  )
}
