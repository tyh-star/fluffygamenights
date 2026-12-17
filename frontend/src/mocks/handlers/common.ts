import { HttpResponse } from 'msw'
import { z } from 'zod'
import { detectCardBrand, isCardExpired, luhnValid } from '../../lib/card'

export type ErrorDetail = { field?: string; issue: string }

export const apiError = (
  status: number,
  code: string,
  message: string,
  details: ErrorDetail[] = [],
) => HttpResponse.json({ code, message, details }, { status })

export const validationError = (details: ErrorDetail[]) =>
  apiError(400, 'VALIDATION_ERROR', 'Validation failed', details)

export const unauthenticated = () => apiError(401, 'UNAUTHENTICATED', 'Sign in required')

export function zodDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.map((i) => ({ field: i.path.join('.') || undefined, issue: i.message }))
}

/** Parses a JSON body; returns the data or a ready-made 400 response. */
export async function parseBody<T extends z.ZodType>(request: Request, schema: T) {
  const body: unknown = await request.json().catch(() => null)
  const result = schema.safeParse(body)
  if (!result.success) return { response: validationError(zodDetails(result.error)) }
  return { data: result.data as z.output<T> }
}

export const PROVINCES = [
  'AB',
  'BC',
  'MB',
  'NB',
  'NL',
  'NS',
  'NT',
  'NU',
  'ON',
  'PE',
  'QC',
  'SK',
  'YT',
] as const

export const address = z.object({
  street: z.string().trim().min(1),
  city: z.string().trim().min(1),
  province: z.enum(PROVINCES),
  postal: z
    .string()
    .regex(/^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/, 'must be a Canadian postal code')
    .overwrite((p) => {
      const c = p.replace(/[ -]/g, '').toUpperCase()
      return `${c.slice(0, 3)} ${c.slice(3)}`
    }),
  phone: z
    .string()
    .nullish()
    .transform((p) => p || null),
})

export const cardInput = z.object({
  number: z.string().regex(/^\d{13,19}$/, 'must be 13 to 19 digits'),
  expMonth: z.number().int().min(1).max(12),
  expYear: z.number().int(),
  cvv: z.string().regex(/^\d{3,4}$/, 'must be 3 or 4 digits'),
})

/** What payment-service would do: Luhn + brand + expiry. Returns a CardSummary or details. */
export function tokenize(card: z.output<typeof cardInput>) {
  const details: ErrorDetail[] = []
  const brand = detectCardBrand(card.number)
  if (!luhnValid(card.number)) details.push({ field: 'card.number', issue: 'invalid card number' })
  else if (!brand) details.push({ field: 'card.number', issue: 'unsupported card brand' })
  if (isCardExpired(card.expMonth, card.expYear))
    details.push({ field: 'card.expYear', issue: 'card has expired' })
  if (details.length || !brand) return { details }
  // Only the summary is kept; number and CVV are dropped here.
  return {
    summary: {
      brand,
      last4: card.number.slice(-4),
      expMonth: card.expMonth,
      expYear: card.expYear,
    },
  }
}
