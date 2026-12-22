import { handleEndpoints } from 'payload'

import config from '@/payload.config'

/** A request through Payload's real REST router, routes it registers by itself included. */
export const rest = (
  method: string,
  path: string,
  headers: Headers = new Headers(),
  body?: unknown,
): Promise<Response> =>
  handleEndpoints({
    config,
    request: new Request(`http://localhost:3000/api${path}`, {
      method,
      headers: new Headers([...headers, ['Content-Type', 'application/json']]),
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  })

/** The `Cookie` header value of an admin signed into the panel. */
export const adminCookie = async (email: string, password: string): Promise<string> => {
  const response = await rest('POST', '/admins/login', new Headers(), { email, password })
  return response.headers.get('set-cookie')!.split(';')[0]
}
