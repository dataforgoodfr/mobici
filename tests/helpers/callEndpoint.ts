import { APIError, createLocalReq, type Endpoint, type Payload } from 'payload'

import { signedInHeaders } from './signedInHeaders'

/**
 * Calls a custom endpoint as the HTTP layer would: anonymous unless `citizen`,
 * an account id, is given. A thrown `APIError` (404…) comes back as a status, the way Payload's
 * router would turn it into a response.
 */
export const callEndpoint = async (
  payload: Payload,
  endpoint: Endpoint,
  body: Record<string, unknown>,
  {
    id,
    citizen,
    formData,
    headers = {},
  }: {
    id?: number | string
    citizen?: number
    /** A function runs when the endpoint reads the body. */
    formData?: FormData | (() => Promise<FormData>)
    headers?: Record<string, string>
  } = {},
) => {
  const req = await createLocalReq({}, payload)
  if (citizen) req.headers = await signedInHeaders(req, citizen)
  for (const [name, value] of Object.entries(headers)) req.headers.set(name, value)
  req.routeParams = { id }
  req.json = async () => body
  req.formData = async () =>
    typeof formData === 'function' ? formData() : (formData ?? new FormData())
  try {
    const response = await endpoint.handler(req)
    return { status: response.status, data: await response.json() }
  } catch (error) {
    if (error instanceof APIError) return { status: error.status, data: { error: error.message } }
    throw error
  }
}
