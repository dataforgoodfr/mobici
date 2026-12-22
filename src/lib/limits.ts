/** Shared by the public endpoints, the collections and the form inputs. */
export const MAX_PSEUDO_LENGTH = 50
export const MAX_CITY_LENGTH = 100
export const MAX_ANSWER_LENGTH = 2000

/** RFC 5321. Endpoint only: no real address gets near it, this just stops abuse. */
export const MAX_EMAIL_LENGTH = 254

export const ANSWER_TOO_LONG_ERROR = `Une réponse est trop longue (${MAX_ANSWER_LENGTH} caractères maximum).`
