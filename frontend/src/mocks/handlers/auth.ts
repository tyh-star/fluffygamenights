import { http, HttpResponse } from 'msw'
import { z } from 'zod'
import {
  createUser,
  findUserByEmail,
  getOrder,
  listOrders,
  toMe,
  tokenFor,
  userFromAuthHeader,
  type UserRecord,
} from '../authDb'
import { mergeGuestCart, priceCart } from '../cartDb'
import {
  address,
  apiError,
  cardInput,
  parseBody,
  tokenize,
  unauthenticated,
  validationError,
  zodDetails,
  type ErrorDetail,
} from './common'

const nullableUuid = z.uuid().nullish()

const registerBody = z.object({
  email: z.email(),
  password: z.string().min(8),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  shippingAddress: address,
  billingSameAsShipping: z.boolean(),
  billingAddress: address.nullish(),
  card: cardInput.nullish(),
  guestCartId: nullableUuid,
})

const loginBody = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
  guestCartId: nullableUuid,
})

const updateBody = registerBody.pick({
  firstName: true,
  lastName: true,
  shippingAddress: true,
  billingSameAsShipping: true,
  billingAddress: true,
  card: true,
})

const passwordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
})

const pageParams = z.object({
  page: z.coerce.number().int().min(0).default(0),
  size: z.coerce.number().int().min(1).max(50).default(10),
})

/** Signs the user in, merging the guest cart (body id, else X-Cart-Id header) into theirs. */
function authResponse(
  user: UserRecord,
  status: number,
  request: Request,
  guestCartId: string | null | undefined,
) {
  const merged = mergeGuestCart(user.id, guestCartId ?? request.headers.get('X-Cart-Id'))
  return HttpResponse.json(
    {
      token: tokenFor(user.id),
      user: toMe(user),
      cart: priceCart(merged.cart, user.shippingAddress?.province),
      adjustments: merged.adjustments,
    },
    { status },
  )
}

/** billingAddress is required (and stored) only when it differs from shipping. */
function billingProblem(b: { billingSameAsShipping: boolean; billingAddress?: unknown }) {
  return !b.billingSameAsShipping && !b.billingAddress
    ? [{ field: 'billingAddress', issue: 'required when billingSameAsShipping is false' }]
    : []
}

export const authHandlers = [
  http.post('/api/auth/register', async ({ request }) => {
    const parsed = await parseBody(request, registerBody)
    if (parsed.response) return parsed.response
    const body = parsed.data
    const details: ErrorDetail[] = billingProblem(body)
    let card = null
    if (body.card) {
      const t = tokenize(body.card)
      if (t.details) details.push(...t.details)
      else card = t.summary
    }
    if (details.length) return validationError(details)
    if (findUserByEmail(body.email)) {
      return apiError(409, 'EMAIL_TAKEN', 'Email already registered', [
        { field: 'email', issue: 'already registered' },
      ])
    }
    const user = createUser({
      email: body.email.trim().toLowerCase(),
      password: body.password,
      firstName: body.firstName,
      lastName: body.lastName,
      shippingAddress: body.shippingAddress,
      billingSameAsShipping: body.billingSameAsShipping,
      billingAddress: body.billingSameAsShipping ? null : (body.billingAddress ?? null),
      card,
    })
    return authResponse(user, 201, request, body.guestCartId)
  }),

  http.post('/api/auth/login', async ({ request }) => {
    const parsed = await parseBody(request, loginBody)
    if (parsed.response) return parsed.response
    const user = findUserByEmail(parsed.data.email)
    if (!user || user.password !== parsed.data.password) {
      return apiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
    }
    return authResponse(user, 200, request, parsed.data.guestCartId)
  }),

  http.get('/api/me', ({ request }) => {
    const user = userFromAuthHeader(request.headers.get('Authorization'))
    return user ? HttpResponse.json(toMe(user)) : unauthenticated()
  }),

  http.put('/api/me', async ({ request }) => {
    const user = userFromAuthHeader(request.headers.get('Authorization'))
    if (!user) return unauthenticated()
    const parsed = await parseBody(request, updateBody)
    if (parsed.response) return parsed.response
    const body = parsed.data
    const details: ErrorDetail[] = billingProblem(body)
    let card = user.card // omitted/null keeps the existing card
    if (body.card) {
      const t = tokenize(body.card)
      if (t.details) details.push(...t.details)
      else card = t.summary
    }
    if (details.length) return validationError(details)
    Object.assign(user, {
      firstName: body.firstName,
      lastName: body.lastName,
      shippingAddress: body.shippingAddress,
      billingSameAsShipping: body.billingSameAsShipping,
      billingAddress: body.billingSameAsShipping ? null : (body.billingAddress ?? null),
      card,
    })
    return HttpResponse.json(toMe(user))
  }),

  http.put('/api/me/password', async ({ request }) => {
    const user = userFromAuthHeader(request.headers.get('Authorization'))
    if (!user) return unauthenticated()
    const parsed = await parseBody(request, passwordBody)
    if (parsed.response) return parsed.response
    if (parsed.data.currentPassword !== user.password) {
      return validationError([{ field: 'currentPassword', issue: 'incorrect password' }])
    }
    user.password = parsed.data.newPassword
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('/api/me/orders', ({ request }) => {
    const user = userFromAuthHeader(request.headers.get('Authorization'))
    if (!user) return unauthenticated()
    const sp = new URL(request.url).searchParams
    const result = pageParams.safeParse({
      page: sp.get('page') ?? undefined,
      size: sp.get('size') ?? undefined,
    })
    if (!result.success) return validationError(zodDetails(result.error))
    return HttpResponse.json(listOrders(user.id, result.data.page, result.data.size))
  }),

  http.get('/api/me/orders/:id', ({ request, params }) => {
    const user = userFromAuthHeader(request.headers.get('Authorization'))
    if (!user) return unauthenticated()
    const id = Number(params.id)
    if (!Number.isInteger(id))
      return validationError([{ field: 'id', issue: 'must be an integer' }])
    const order = getOrder(user.id, id)
    return order ? HttpResponse.json(order) : apiError(404, 'NOT_FOUND', 'Order not found')
  }),
]
