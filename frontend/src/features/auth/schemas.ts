import { z } from 'zod'
import { isCardExpired, luhnValid } from '../../lib/card'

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
export type Province = (typeof PROVINCES)[number]

export const PROVINCE_NAMES: Record<Province, string> = {
  AB: 'Alberta',
  BC: 'British Columbia',
  MB: 'Manitoba',
  NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia',
  NT: 'Northwest Territories',
  NU: 'Nunavut',
  ON: 'Ontario',
  PE: 'Prince Edward Island',
  QC: 'Quebec',
  SK: 'Saskatchewan',
  YT: 'Yukon',
}

export const POSTAL_RE = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/

/** "m5h-2n2" -> "M5H 2N2" */
export function normalizePostal(postal: string): string {
  const c = postal.replace(/[\s-]/g, '').toUpperCase()
  return `${c.slice(0, 3)} ${c.slice(3)}`
}

const required = (label: string) => z.string().trim().min(1, `${label} is required`)

// ---------------------------------------------------------------- email / login

export const emailSchema = z.email('Enter a valid email address')

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
})

export const passwordSchema = z.string().min(8, 'Password must be at least 8 characters')

// ---------------------------------------------------------------- address

export const addressSchema = z.object({
  street: required('Street address'),
  city: required('City'),
  province: z.enum(PROVINCES, { error: 'Choose a province' }),
  postal: z
    .string()
    .trim()
    .regex(POSTAL_RE, 'Enter a valid postal code, like M5H 2N2')
    .overwrite(normalizePostal),
  phone: z
    .string()
    .trim()
    .nullish()
    .refine((v) => !v || /^\+?[\d\s().-]{7,20}$/.test(v), 'Enter a valid phone number')
    .transform((v) => v || null),
})

// ---------------------------------------------------------------- card

const toYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))

export const cardSchema = z
  .object({
    number: z
      .string()
      .trim()
      .overwrite((s) => s.replace(/[\s-]/g, ''))
      .regex(/^\d{13,19}$/, 'Enter the 13 to 19 digit card number')
      .refine(luhnValid, 'That card number is not valid'),
    expMonth: z
      .string()
      .trim()
      .regex(/^(0?[1-9]|1[0-2])$/, 'Enter the month as MM, 01 to 12'),
    expYear: z
      .string()
      .trim()
      .regex(/^(\d{2}|\d{4})$/, 'Enter the year as YY'),
    cvv: z
      .string()
      .trim()
      .regex(/^\d{3,4}$/, 'Enter the 3 or 4 digit CVV'),
  })
  .check((ctx) => {
    if (ctx.issues.length > 0) return // malformed month/year already reported
    const { expMonth, expYear } = ctx.value
    if (isCardExpired(Number(expMonth), toYear(expYear))) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value,
        path: ['expYear'],
        message: 'This card has expired',
      })
    }
  })
  // Numbers only after every string-level check passed (field-level pipes would make
  // the inferred output keys optional).
  .transform((c) => ({
    number: c.number,
    expMonth: Number(c.expMonth),
    expYear: toYear(c.expYear),
    cvv: c.cvv,
  }))

const rawCard = z.object({
  number: z.string(),
  expMonth: z.string(),
  expYear: z.string(),
  cvv: z.string(),
})

/**
 * Card section where leaving every field blank means "no card" (null);
 * a partly filled card is validated in full.
 */
export const optionalCardSchema = rawCard.transform((raw, ctx) => {
  if (Object.values(raw).every((v) => v.trim() === '')) return null
  const result = cardSchema.safeParse(raw)
  if (result.success) return result.data
  for (const issue of result.error.issues) {
    ctx.issues.push({ code: 'custom', input: raw, path: issue.path, message: issue.message })
  }
  return z.NEVER
})

// ---------------------------------------------------------------- profile / register

const profileCommon = {
  firstName: required('First name'),
  lastName: required('Last name'),
  shippingAddress: addressSchema,
  card: optionalCardSchema,
}

/** Billing address is only validated (and kept) when it differs from shipping. */
function billingBranches<T extends z.ZodRawShape>(shape: T) {
  return z.discriminatedUnion('billingSameAsShipping', [
    z.object({
      ...shape,
      billingSameAsShipping: z.literal(true),
      billingAddress: z.unknown().transform(() => null),
    }),
    z.object({
      ...shape,
      billingSameAsShipping: z.literal(false),
      billingAddress: addressSchema,
    }),
  ])
}

export const profileSchema = billingBranches(profileCommon)

export const registerSchema = billingBranches({
  ...profileCommon,
  email: emailSchema,
  password: passwordSchema,
  confirmPassword: z.string(),
}).refine((v) => v.password === v.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match',
  // Run even when other fields failed, so every problem shows at once.
  when: () => true,
})

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
    when: () => true,
  })

// ---------------------------------------------------------------- form value types

export interface AddressFormValues {
  street: string
  city: string
  province: string
  postal: string
  phone: string
}

export interface CardFormValues {
  number: string
  expMonth: string
  expYear: string
  cvv: string
  /** Cardholder name; only used at checkout. */
  holder?: string
}

export interface ProfileFormValues {
  firstName: string
  lastName: string
  shippingAddress: AddressFormValues
  billingSameAsShipping: boolean
  billingAddress: AddressFormValues
  card: CardFormValues
}

export interface RegisterFormValues extends ProfileFormValues {
  email: string
  password: string
  confirmPassword: string
}

export interface ChangePasswordFormValues {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

export const emptyAddress = (): AddressFormValues => ({
  street: '',
  city: '',
  province: '',
  postal: '',
  phone: '',
})

export const emptyCard = (): CardFormValues => ({
  number: '',
  expMonth: '',
  expYear: '',
  cvv: '',
})

export type ProfileInput = z.output<typeof profileSchema>
export type RegisterInput = z.output<typeof registerSchema>
