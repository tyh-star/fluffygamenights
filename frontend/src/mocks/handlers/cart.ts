import { http, HttpResponse } from 'msw'
import { z } from 'zod'
import type { components } from '../../api/schema'
import { addOrder, findIdempotentOrder, userFromAuthHeader, type UserRecord } from '../authDb'
import {
  addItem,
  bundleDiscounts,
  clearCart,
  CartError,
  createGuestCart,
  findCart,
  priceCart,
  removeLine,
  setLineQty,
  stockProblems,
  taxCents,
  unavailableProducts,
  userCart,
  DEFAULT_TAX_PROVINCE,
  TAX_BPS,
  type CartOwner,
} from '../cartDb'
import { adjustStock, findProduct } from '../db'
import { authorize } from '../payment'
import {
  address,
  apiError,
  cardInput,
  parseBody,
  tokenize,
  unauthenticated,
  validationError,
  type ErrorDetail,
} from './common'

type Address = components['schemas']['Address']
type CardSummary = components['schemas']['CardSummary']
type OrderItem = components['schemas']['OrderItem']

const cartError = (e: CartError) => apiError(e.status, e.code, e.message, e.details)

interface Resolved {
  owner: CartOwner
  /** Province for the cart's tax estimate. */
  province: string
}

/** Signed-in: the token decides (X-Cart-Id ignored). Guest: X-Cart-Id. */
function resolveOwner(request: Request): Resolved | Response {
  const auth = request.headers.get('Authorization')
  if (auth) {
    const user = userFromAuthHeader(auth)
    if (!user) return unauthenticated()
    return {
      owner: { userId: user.id },
      province: user.shippingAddress?.province ?? DEFAULT_TAX_PROVINCE,
    }
  }
  const cartId = request.headers.get('X-Cart-Id')
  if (!cartId) return apiError(404, 'NOT_FOUND', 'Cart not found')
  return { owner: { guestCartId: cartId }, province: DEFAULT_TAX_PROVINCE }
}

/** Runs `fn` against the caller's cart and returns the re-priced cart (or the error). */
async function withCart(request: Request, fn: (cart: ReturnType<typeof findCart>) => void) {
  const resolved = resolveOwner(request)
  if (resolved instanceof Response) return resolved
  try {
    const cart = findCart(resolved.owner)
    fn(cart)
    return HttpResponse.json(priceCart(cart, resolved.province))
  } catch (e) {
    if (e instanceof CartError) return cartError(e)
    throw e
  }
}

const addBody = z.object({
  productId: z.number().int(),
  qty: z.number().int().min(1),
})
const qtyBody = z.object({ qty: z.number().int().min(1) })

const lineIdOf = (raw: unknown) => (/^\d+$/.test(String(raw)) ? Number(raw) : NaN)

// ---------------------------------------------------------------- checkout

const checkoutCard = cardInput.extend({ holder: z.string().trim().min(1) })

const checkoutBody = z.object({
  expectedTotalCents: z.number().int().min(0),
  shipping: z.union([
    z.strictObject({ useSaved: z.literal(true) }),
    z.strictObject({ useSaved: z.literal(false), address }),
  ]),
  billing: z.union([
    z.strictObject({ sameAsShipping: z.literal(true) }),
    z.strictObject({ useSaved: z.literal(true) }),
    z.strictObject({ address }),
  ]),
  payment: z.union([
    z.strictObject({ useSaved: z.literal(true) }),
    z.strictObject({ useSaved: z.literal(false), card: checkoutCard }),
  ]),
  saveAsDefault: z.boolean().default(false),
})
type CheckoutBody = z.output<typeof checkoutBody>

/** Resolves the three choices to concrete data, or returns validation details. */
function resolveChoices(user: UserRecord, body: CheckoutBody) {
  const details: ErrorDetail[] = []

  let shipping: Address | null = null
  if ('address' in body.shipping) shipping = body.shipping.address
  else {
    shipping = user.shippingAddress
    if (!shipping) details.push({ field: 'shipping', issue: 'no saved shipping address' })
  }

  let billing: Address | null = null
  if ('sameAsShipping' in body.billing) billing = shipping
  else if ('useSaved' in body.billing) {
    billing = user.billingSameAsShipping ? user.shippingAddress : user.billingAddress
    if (!billing) details.push({ field: 'billing', issue: 'no saved billing address' })
  } else billing = body.billing.address

  let card: CardSummary | null = null
  if ('card' in body.payment) {
    const t = tokenize(body.payment.card)
    if (t.details) {
      details.push(...t.details.map((d) => ({ ...d, field: `payment.${d.field}` })))
    } else card = t.summary
  } else {
    card = user.card
    if (!card) details.push({ field: 'payment', issue: 'no saved card' })
  }

  return { shipping, billing, card, details }
}

const isUuid = (v: string | null): v is string => !!v && z.uuid().safeParse(v).success

async function handleCheckout(request: Request) {
  const user = userFromAuthHeader(request.headers.get('Authorization'))
  if (!user) return unauthenticated()

  const key = request.headers.get('Idempotency-Key')
  if (!isUuid(key)) {
    return validationError([{ field: 'Idempotency-Key', issue: 'must be a UUID' }])
  }
  const previous = findIdempotentOrder(user.id, key)
  if (previous) return HttpResponse.json(previous, { status: 201 })

  const parsed = await parseBody(request, checkoutBody)
  if (parsed.response) return parsed.response
  const body = parsed.data
  const { shipping, billing, card, details } = resolveChoices(user, body)
  if (details.length || !shipping || !billing || !card) return validationError(details)

  const cart = userCart(user.id)
  if (cart.lines.length === 0) return apiError(409, 'CART_EMPTY', 'Your cart is empty')
  const unavailable = unavailableProducts(cart)
  if (unavailable.length) {
    return apiError(409, 'PRODUCT_UNAVAILABLE', 'Some items are no longer available', unavailable)
  }
  const shortages = stockProblems(cart)
  if (shortages.length) {
    return apiError(409, 'INSUFFICIENT_STOCK', 'Not enough stock for some items', shortages)
  }

  // Price check is against the cart's own total (the saved-province estimate).
  const repriced = priceCart(cart, user.shippingAddress?.province ?? DEFAULT_TAX_PROVINCE)
  if (repriced.totalCents !== body.expectedTotalCents) {
    return HttpResponse.json(
      {
        code: 'PRICE_CHANGED',
        message: 'Prices changed since you last looked',
        details: [],
        cart: repriced,
      },
      { status: 409 },
    )
  }

  if (authorize(card.last4) === 'DECLINED') {
    return apiError(402, 'PAYMENT_DECLINED', 'Credit Card Authorization Failed.')
  }

  // Order is taxed for the shipping address actually used.
  const discounts = bundleDiscounts(repriced.lines)
  const items: OrderItem[] = repriced.lines.map((l) => {
    const group = l.bundleGroupId ? discounts.get(l.bundleGroupId) : undefined
    const groupSubtotal = group
      ? repriced.lines
          .filter((x) => x.bundleGroupId === l.bundleGroupId)
          .reduce((n, x) => n + x.lineTotalCents, 0)
      : 0
    return {
      productId: l.productId,
      skuSnapshot: findProduct(l.productId)?.sku ?? '',
      nameSnapshot: l.name,
      unitPriceCents: l.unitPriceCents,
      qty: l.qty,
      discountCents: group ? Math.floor((group * l.lineTotalCents) / groupSubtotal) : 0,
      bundleGroupId: l.bundleGroupId,
    }
  })
  // Rounding remainder goes to the first line of each group so the parts add up.
  for (const [groupId, total] of discounts) {
    const members = items.filter((i) => i.bundleGroupId === groupId)
    const allocated = members.reduce((n, i) => n + i.discountCents, 0)
    if (members[0]) members[0].discountCents += total - allocated
  }
  const discountCents = items.reduce((n, i) => n + i.discountCents, 0)
  const subtotal = items.reduce((n, i) => n + i.unitPriceCents * i.qty, 0)
  const order = addOrder(
    {
      userId: user.id,
      shippingAddress: shipping,
      billingAddress: billing,
      card,
      items,
      discountCents,
      taxRateBps: TAX_BPS[shipping.province] ?? TAX_BPS[DEFAULT_TAX_PROVINCE],
      taxCents: taxCents(shipping.province, subtotal - discountCents),
    },
    key,
  )

  for (const i of items) adjustStock(i.productId, -i.qty)
  clearCart(cart)

  if (body.saveAsDefault) {
    if ('address' in body.shipping) user.shippingAddress = shipping
    if ('address' in body.billing) {
      user.billingAddress = billing
      user.billingSameAsShipping = false
    } else if ('sameAsShipping' in body.billing && 'address' in body.shipping) {
      user.billingAddress = null
      user.billingSameAsShipping = true
    }
    if ('card' in body.payment) user.card = card
  }
  return HttpResponse.json(order, { status: 201 })
}

export const cartHandlers = [
  http.post('/api/cart', () => HttpResponse.json({ cartId: createGuestCart() }, { status: 201 })),

  http.get('/api/cart', ({ request }) => withCart(request, () => {})),

  http.post('/api/cart/items', async ({ request }) => {
    const parsed = await parseBody(request, addBody)
    if (parsed.response) return parsed.response
    const { productId, qty } = parsed.data
    return withCart(request, (cart) => addItem(cart, productId, qty))
  }),

  http.patch('/api/cart/items/:lineId', async ({ request, params }) => {
    const lineId = lineIdOf(params.lineId)
    if (Number.isNaN(lineId))
      return validationError([{ field: 'lineId', issue: 'must be an integer' }])
    const parsed = await parseBody(request, qtyBody)
    if (parsed.response) return parsed.response
    return withCart(request, (cart) => setLineQty(cart, lineId, parsed.data.qty))
  }),

  http.delete('/api/cart/items/:lineId', ({ request, params }) => {
    const lineId = lineIdOf(params.lineId)
    if (Number.isNaN(lineId))
      return validationError([{ field: 'lineId', issue: 'must be an integer' }])
    return withCart(request, (cart) => removeLine(cart, lineId))
  }),

  http.post('/api/checkout', ({ request }) => handleCheckout(request)),
]
