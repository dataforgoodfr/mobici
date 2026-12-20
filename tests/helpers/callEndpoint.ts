import { APIError, createLocalReq, type Endpoint, type Payload } from 'payload'

/**
 * Calls a custom endpoint as the HTTP layer would: anonymous unless `citizen`
 * is given. A thrown `APIError` (404…) comes back as a status, the way Payload's
 * router would turn it into a response.
 */
export const callEndpoint = async (
  payload: Payload,
  endpoint: Endpoint,
  body: Record<string, unknown>,
  { id, citizen }: { id?: number | string; citizen?: number } = {},
) => {
  const req = await createLocalReq({}, payload)
  if (citizen) {
    req.user = {
      ...(await payload.findByID({ collection: 'citizens', id: citizen })),
      collection: 'citizens',
    }
  }
  req.routeParams = { id }
  req.json = async () => body
  try {
    const response = await endpoint.handler(req)
    return { status: response.status, data: await response.json() }
  } catch (error) {
    if (error instanceof APIError) return { status: error.status, data: { error: error.message } }
    throw error
  }
}
