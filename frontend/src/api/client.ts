import createClient, { type Middleware } from 'openapi-fetch'
import { ApiError } from './errors'
import type { paths } from './schema'

export const TOKEN_KEY = 'fgn.token'
export const CART_ID_KEY = 'fgn.cartId'

/** JWT and guest-cart id headers (when present); shared by the client and plain fetch calls. */
export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {}
  const token = localStorage.getItem(TOKEN_KEY)
  const cartId = localStorage.getItem(CART_ID_KEY)
  if (token) headers.Authorization = `Bearer ${token}`
  if (cartId) headers['X-Cart-Id'] = cartId
  return headers
}

/** Attaches the JWT and guest-cart id (when present) to every request. */
const authMiddleware: Middleware = {
  onRequest({ request }) {
    for (const [name, value] of Object.entries(authHeaders())) request.headers.set(name, value)
    return request
  },
}

/**
 * Absolute API URL. Same-origin in the browser; an absolute URL is needed so
 * Node's fetch (used under jsdom in tests) can resolve it.
 */
export const apiUrl = (path = '') => `${globalThis.location?.origin ?? ''}/api${path}`

export const api = createClient<paths>({
  baseUrl: apiUrl(),
  // Resolve fetch per call: openapi-fetch otherwise captures it at import time, before
  // MSW patches globalThis.fetch in tests.
  fetch: (request) => globalThis.fetch(request),
})
api.use(authMiddleware)

interface FetchResult<T> {
  data?: T
  error?: unknown
  response: Response
}

/**
 * Resolves with `data` or throws ApiError. Network failures (fetch rejects)
 * become ApiError with code "NETWORK" and status 0.
 */
export async function unwrap<T>(promise: Promise<FetchResult<T>>): Promise<T> {
  let result: FetchResult<T>
  try {
    result = await promise
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(0, 'NETWORK', e instanceof Error ? e.message : 'Network error')
  }
  if (result.error !== undefined || !result.response.ok) {
    const body = (result.error ?? {}) as { code?: string; message?: string; details?: never[] }
    throw new ApiError(
      result.response.status,
      body.code ?? 'UNKNOWN',
      body.message ?? result.response.statusText,
      body.details ?? [],
      body,
    )
  }
  return result.data as T
}
