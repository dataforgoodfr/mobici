import type { CampaignStatus } from '@/fields/campaign'
import { CHANNEL_TYPES, type ChannelType } from '@/fields/channels'
import {
  MAX_CAMPAIGN_TITLE_LENGTH,
  MAX_CONTEXT_LENGTH,
  MAX_DEMAND_LENGTH,
  MAX_KEY_DATES,
  MAX_LINE_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_STAKES_LENGTH,
  MAX_TWEET_LENGTH,
} from '@/lib/limits'
import { cleanRichText, richTextLength, type RichTextState } from '@/lib/richText'
import type { Interpellation } from '@/payload-types'

export const KEY_DATE_STATES = ['done', 'current', 'upcoming'] as const

export type KeyDate = {
  /** Absent until saved. Sent back so that the row keeps its translations. */
  id?: string
  label: string
  dateLabel: string
  state: (typeof KEY_DATE_STATES)[number]
}

export type ChannelMessage = { channelType: ChannelType; subject: string; body: string }

/** What the dashboard edits of an interpellation. Texts are always cleaned. Dates are `YYYY-MM-DD`, `''` when unset. */
export type CampaignForm = {
  title: string
  context: RichTextState | null
  stakes: RichTextState | null
  demand: RichTextState | null
  startDate: string
  endDate: string
  timeline: KeyDate[]
  /** One per selected channel. */
  messages: ChannelMessage[]
}

export const EMPTY_CAMPAIGN_FORM: CampaignForm = {
  title: '',
  context: null,
  stakes: null,
  demand: null,
  startDate: '',
  endDate: '',
  timeline: [],
  messages: [],
}

/** Keyed by field: `title`, `timeline.0.label`, `messages.email.body`… */
export type CampaignFormErrors = Record<string, string>

export const maxMessageLength = (channelType: ChannelType): number =>
  channelType === 'twitter' ? MAX_TWEET_LENGTH : MAX_MESSAGE_LENGTH

/** A stored date can be at noon UTC (ours) or at midnight in France (the admin panel). */
const toDay = (value: string | null | undefined): string =>
  value
    ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date(value))
    : ''

/** Noon UTC is the same day everywhere the site is read. */
export const toStoredDate = (day: string): string | null => (day ? `${day}T12:00:00.000Z` : null)

const isDay = (value: string): boolean => {
  const date = new Date(`${value}T12:00:00.000Z`)
  // Compared again because `2026-02-31` would silently become March 3rd.
  const exists = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  // A year typed as « 27 » is posted as `0027`, which Payload cannot read back.
  return exists && value >= '2000'
}

export const toCampaignForm = (doc: Interpellation): CampaignForm => ({
  title: doc.title ?? '',
  context: cleanRichText(doc.context),
  stakes: cleanRichText(doc.stakes),
  demand: cleanRichText(doc.demand),
  startDate: toDay(doc.startDate),
  endDate: toDay(doc.endDate),
  timeline: (doc.timeline ?? []).map(({ id, label, dateLabel, state }) => ({
    id: id ?? undefined,
    label: label ?? '',
    dateLabel: dateLabel ?? '',
    state,
  })),
  // The first message of a channel is the one the public page shows.
  messages: CHANNEL_TYPES.flatMap((channelType) => {
    const message = doc.defaultMessages?.find((row) => row.channelType === channelType)
    return message
      ? [{ channelType, subject: message.subject ?? '', body: message.body ?? '' }]
      : []
  }),
})

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((row) => typeof row === 'object' && row !== null) : []

/** A form out of whatever was posted. Its content still has to go through the validation. */
export const readCampaignForm = (value: unknown): CampaignForm => {
  const [body = {}] = rows([value])
  return {
    title: text(body.title),
    context: cleanRichText(body.context),
    stakes: cleanRichText(body.stakes),
    demand: cleanRichText(body.demand),
    startDate: text(body.startDate),
    endDate: text(body.endDate),
    timeline: rows(body.timeline).map((row) => ({
      id: text(row.id) || undefined,
      label: text(row.label),
      dateLabel: text(row.dateLabel),
      state: KEY_DATE_STATES.find((state) => state === row.state) ?? 'upcoming',
    })),
    messages: CHANNEL_TYPES.flatMap((channelType) => {
      const message = rows(body.messages).find((row) => row.channelType === channelType)
      return message
        ? [
            {
              channelType,
              subject: channelType === 'email' ? text(message.subject) : '',
              body: text(message.body),
            },
          ]
        : []
    }),
  }
}

const tooLong = (max: number): string => `${max} caractères maximum.`

/** Run in the browser to point at the fields, and on the server, which decides. */
export const validateCampaignForm = (
  form: CampaignForm,
  status: CampaignStatus,
): CampaignFormErrors => {
  const isPublic = status !== 'draft'
  const errors: CampaignFormErrors = {}

  if (!form.title.trim()) errors.title = 'Donnez un nom à la campagne.'
  else if (form.title.trim().length > MAX_CAMPAIGN_TITLE_LENGTH) {
    errors.title = tooLong(MAX_CAMPAIGN_TITLE_LENGTH)
  }

  const texts = [
    ['context', MAX_CONTEXT_LENGTH, 'Le contexte est nécessaire pour publier.'],
    ['stakes', MAX_STAKES_LENGTH, null],
    ['demand', MAX_DEMAND_LENGTH, "L'objectif est nécessaire pour publier."],
  ] as const
  for (const [field, max, missing] of texts) {
    if (isPublic && missing && !form[field]) errors[field] = missing
    else if (richTextLength(form[field]) > max) errors[field] = tooLong(max)
  }

  for (const field of ['startDate', 'endDate'] as const) {
    if (form[field] && !isDay(form[field])) errors[field] = "Cette date n'est pas valide."
  }
  if (form.startDate && form.endDate && form.endDate < form.startDate) {
    errors.endDate ??= 'La fin doit être après le début.'
  }

  if (form.timeline.length > MAX_KEY_DATES) {
    errors.timeline = `${MAX_KEY_DATES} dates clés maximum.`
  }
  form.timeline.forEach(({ label, dateLabel }, index) => {
    if (!label.trim()) errors[`timeline.${index}.label`] = 'Donnez un nom à cette date.'
    else if (label.trim().length > MAX_LINE_LENGTH) {
      errors[`timeline.${index}.label`] = tooLong(MAX_LINE_LENGTH)
    }
    if (dateLabel.trim().length > MAX_LINE_LENGTH) {
      errors[`timeline.${index}.dateLabel`] = tooLong(MAX_LINE_LENGTH)
    }
  })

  for (const { channelType, subject, body } of form.messages) {
    const max = maxMessageLength(channelType)
    if (!body.trim()) errors[`messages.${channelType}.body`] = 'Rédigez le message de ce canal.'
    else if (body.trim().length > max) errors[`messages.${channelType}.body`] = tooLong(max)
    if (subject.trim().length > MAX_LINE_LENGTH) {
      errors[`messages.${channelType}.subject`] = tooLong(MAX_LINE_LENGTH)
    }
  }

  return errors
}
