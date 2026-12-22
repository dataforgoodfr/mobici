import type { Locale } from '@/lib/locale'

const INTL_LOCALE: Record<Locale, string> = {
  fr: 'fr-FR',
}

const numberFormatters = new Map<Locale, Intl.NumberFormat>()

const numberFormatterFor = (locale: Locale): Intl.NumberFormat => {
  const cached = numberFormatters.get(locale)
  if (cached) return cached

  const formatter = new Intl.NumberFormat(INTL_LOCALE[locale])
  numberFormatters.set(locale, formatter)
  return formatter
}

/** Thousands-separated formatting for the given locale, e.g. `12 480` in `fr`. */
export const formatCount = (value: number, locale: Locale = 'fr'): string =>
  numberFormatterFor(locale).format(value)

const dateFormatters = new Map<Locale, Intl.DateTimeFormat>()

const dateFormatterFor = (locale: Locale): Intl.DateTimeFormat => {
  const cached = dateFormatters.get(locale)
  if (cached) return cached

  const formatter = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  dateFormatters.set(locale, formatter)
  return formatter
}

/** `28 avr. 2026` for the header's date pill. `value` is a Payload date field's ISO string. */
export const formatDate = (value: string, locale: Locale = 'fr'): string =>
  dateFormatterFor(locale).format(new Date(value))
