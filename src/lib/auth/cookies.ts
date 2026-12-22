import { generateCookie } from 'payload'

const isProduction = process.env.NODE_ENV === 'production'

/** A cookie scripts cannot read. `maxAge` is in seconds; 0 clears it. */
export const authCookie = (name: string, value: string, maxAge: number): string =>
  generateCookie<false>({
    name,
    value,
    httpOnly: true,
    path: '/',
    sameSite: 'Lax',
    secure: isProduction,
    ...(maxAge > 0 ? { maxAge } : { expires: new Date(0) }),
    returnCookieAsObject: false,
  })
