/** Shared by the public endpoints, the collections and the form inputs. */
export const MAX_PSEUDO_LENGTH = 50
export const MAX_CITY_LENGTH = 100
export const MAX_ANSWER_LENGTH = 2000

/** RFC 5321. Endpoint only: no real address gets near it, this just stops abuse. */
export const MAX_EMAIL_LENGTH = 254

export const ANSWER_TOO_LONG_ERROR = `Une réponse est trop longue (${MAX_ANSWER_LENGTH} caractères maximum).`

/** What the dashboard accepts. The admin panel is not limited. */
export const MAX_CAMPAIGN_TITLE_LENGTH = 100
export const MAX_CONTEXT_LENGTH = 500
export const MAX_STAKES_LENGTH = 500
export const MAX_DEMAND_LENGTH = 250
export const MAX_KEY_DATES = 4
/** One-line fields: a key date's label and date, an email's subject. */
export const MAX_LINE_LENGTH = 150
export const MAX_TWEET_LENGTH = 280
export const MAX_MESSAGE_LENGTH = 5000
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
