import { createHash, randomBytes } from 'node:crypto'

/** A secret handed to a person (magic link, session). Only its hash is ever stored. */
export const newToken = (): string => randomBytes(32).toString('base64url')

/** SHA-256 is enough: the token is random, not a password someone could guess. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')
