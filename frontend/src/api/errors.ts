import type { components } from './schema'

export type ErrorDetail = components['schemas']['ErrorDetail']
/** Server error codes plus the client-only "NETWORK" (request never got a response). */
export type ApiErrorCode = components['schemas']['ErrorCode'] | 'NETWORK' | (string & {})

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly details: ErrorDetail[]
  /** The parsed error body, for codes that carry extra data (e.g. PRICE_CHANGED's `cart`). */
  readonly body: unknown

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details: ErrorDetail[] = [],
    body?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
    this.body = body
  }
}

const MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'Please check the highlighted fields.',
  INVALID_CREDENTIALS: 'Wrong email or password.',
  UNAUTHENTICATED: 'Please sign in to continue.',
  PAYMENT_DECLINED: 'Credit Card Authorization Failed.',
  FORBIDDEN: "You don't have access to that page.",
  NOT_FOUND: "We couldn't find that.",
  INSUFFICIENT_STOCK: 'Not enough stock for one of your items.',
  PRICE_CHANGED: 'Prices changed since you last looked. Please review your cart.',
  CART_EMPTY: 'Your cart is empty.',
  PRODUCT_UNAVAILABLE: 'That game is no longer available.',
  EMAIL_TAKEN: 'An account with that email already exists.',
  SKU_TAKEN: 'That SKU is already used.',
  ALREADY_REVIEWED: "You've already reviewed this game.",
  RATE_LIMITED: 'Too many attempts. Try again in a minute.',
  PAYMENT_UNAVAILABLE: 'Payments are unavailable right now. Please try again.',
  INVALID_BUNDLE: "That bundle isn't valid.",
  NETWORK: "We couldn't reach the server. Check your connection and try again.",
}
const DEFAULT_MESSAGE = 'Something went wrong. Please try again.'

/** User-facing text for an error code. */
export function messageFor(code: string | undefined): string {
  return (code && MESSAGES[code]) || DEFAULT_MESSAGE
}

/** User-facing text for any thrown value. */
export function messageForError(err: unknown): string {
  return messageFor(err instanceof ApiError ? err.code : undefined)
}
