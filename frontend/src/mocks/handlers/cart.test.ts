import { apiUrl } from '../../api/client'
import { findProduct } from '../db'
import { paymentAttempts, setPeriodicDecline } from '../payment'
import { seedBundle } from '../cartDb'

const TOKEN = 'mock-token-1' // demo user, saved shipping ON, saved Visa 4242

interface CallInit {
  method?: string
  body?: unknown
  token?: string
  cartId?: string
  key?: string
}

function call(path: string, init: CallInit = {}) {
  return fetch(apiUrl(path), {
    method: init.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...(init.cartId ? { 'X-Cart-Id': init.cartId } : {}),
      ...(init.key ? { 'Idempotency-Key': init.key } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
}

const newGuest = async () =>
  ((await (await call('/cart', { method: 'POST' })).json()) as { cartId: string }).cartId
const addGuest = (cartId: string, productId: number, qty: number) =>
  call('/cart/items', { method: 'POST', cartId, body: { productId, qty } })
const addUser = (productId: number, qty: number) =>
  call('/cart/items', { method: 'POST', token: TOKEN, body: { productId, qty } })

const savedCheckout = (expectedTotalCents: number) => ({
  expectedTotalCents,
  shipping: { useSaved: true },
  billing: { sameAsShipping: true },
  payment: { useSaved: true },
  saveAsDefault: false,
})
const checkout = (body: unknown, key: string = crypto.randomUUID()) =>
  call('/checkout', { method: 'POST', token: TOKEN, key, body })

describe('cart mock handlers', () => {
  it('creates a guest cart and re-prices every response (13% ON tax, half-up)', async () => {
    const cartId = await newGuest()
    const res = await addGuest(cartId, 1, 2) // Catan 5499 x 2
    expect(res.status).toBe(200)
    const cart = await res.json()
    expect(cart.subtotalCents).toBe(10998)
    expect(cart.taxProvince).toBe('ON')
    expect(cart.taxEstimateCents).toBe(1430) // 1429.74
    expect(cart.totalCents).toBe(12428)
    expect(cart.lines[0]).toMatchObject({
      productId: 1,
      qty: 2,
      lineTotalCents: 10998,
      available: true,
    })

    // Same product adds to the existing line; prices come from the catalogue, not the cart.
    findProduct(1)!.priceCents = 6000
    const again = await (await addGuest(cartId, 1, 1)).json()
    expect(again.lines).toHaveLength(1)
    expect(again.lines[0]).toMatchObject({ qty: 3, unitPriceCents: 6000 })
  })

  it('rejects a missing cart, a user cart by uuid, and unknown lines/products', async () => {
    expect((await call('/cart')).status).toBe(404)
    expect((await call('/cart', { cartId: crypto.randomUUID() })).status).toBe(404)

    const userCart = await (await addUser(1, 1)).json()
    // Never readable by its UUID alone.
    expect((await call('/cart', { cartId: userCart.cartId })).status).toBe(404)

    const cartId = await newGuest()
    expect((await addGuest(cartId, 9999, 1)).status).toBe(404)
    expect(
      (await call('/cart/items/42', { method: 'PATCH', cartId, body: { qty: 1 } })).status,
    ).toBe(404)
    expect((await call('/cart/items/42', { method: 'DELETE', cartId })).status).toBe(404)
    expect((await addGuest(cartId, 1, 0)).status).toBe(400)
    const inactive = await addGuest(cartId, 17, 1)
    expect(inactive.status).toBe(409)
    expect((await inactive.json()).code).toBe('PRODUCT_UNAVAILABLE')
  })

  it('soft stock check: 409 with details and the cart unchanged', async () => {
    const cartId = await newGuest()
    expect((await addGuest(cartId, 19, 2)).status).toBe(200) // stock 3
    const res = await addGuest(cartId, 19, 2)
    expect(res.status).toBe(409)
    const err = await res.json()
    expect(err.code).toBe('INSUFFICIENT_STOCK')
    expect(err.details[0]).toMatchObject({ productId: 19, requested: 4, available: 3 })
    const cart = await (await call('/cart', { cartId })).json()
    expect(cart.lines[0].qty).toBe(2)

    const line = cart.lines[0].lineId
    const patch = await call(`/cart/items/${line}`, { method: 'PATCH', cartId, body: { qty: 9 } })
    expect(patch.status).toBe(409)
    expect((await patch.json()).details[0]).toMatchObject({ requested: 9, available: 3 })
    const ok = await call(`/cart/items/${line}`, { method: 'PATCH', cartId, body: { qty: 3 } })
    expect((await ok.json()).lines[0].qty).toBe(3)
    const gone = await (await call(`/cart/items/${line}`, { method: 'DELETE', cartId })).json()
    expect(gone.lines).toEqual([])
    expect(gone.totalCents).toBe(0)
  })

  it('uses the saved shipping province for the estimate', async () => {
    const cart = await (await addUser(4, 1)).json() // Pandemic 5999
    expect(cart.taxProvince).toBe('ON')
    expect(cart.taxEstimateCents).toBe(780) // 779.87
    expect(cart.totalCents).toBe(6779)
  })

  it('lists bundle groups with their discount and excludes unavailable lines from totals', async () => {
    const cartId = await newGuest()
    seedBundle({ guestCartId: cartId }, 'b1', [
      [5, 1],
      [6, 2],
    ])
    findProduct(13)!.stock = 0
    const cart = await (await call('/cart', { cartId })).json()
    expect(cart.lines.map((l: { bundleGroupId: string }) => l.bundleGroupId)).toEqual(['b1', 'b1'])
    expect(cart.bundles).toEqual([{ bundleGroupId: 'b1', discountCents: 1799 }]) // 10% of 17997
    expect(cart.discountCents).toBe(1799)
    expect(cart.totalCents).toBe(17997 - 1799 + Math.floor(((17997 - 1799) * 1300 + 5000) / 10000))

    findProduct(5)!.active = false
    const after = await (await call('/cart', { cartId })).json()
    expect(after.lines[0]).toMatchObject({ available: false, stockAvailable: 0 })
    expect(after.subtotalCents).toBe(9998)
    expect(after.discountCents).toBe(0)
  })
})

describe('login / register cart merge', () => {
  it('adds same-product lines, caps at stock, reports adjustments and closes the guest cart', async () => {
    await addUser(19, 2) // Gloomhaven, stock 3
    await addUser(1, 1) // Catan
    const guest = await newGuest()
    await addGuest(guest, 19, 3)
    await addGuest(guest, 1, 2)
    await addGuest(guest, 2, 1)
    findProduct(2)!.stock = 0 // Ticket to Ride sells out before login

    const res = await call('/auth/login', {
      method: 'POST',
      body: { email: 'demo@fgn.local', password: 'password123', guestCartId: guest },
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    const byProduct = Object.fromEntries(
      body.cart.lines.map((l: { productId: number; qty: number }) => [l.productId, l.qty]),
    )
    expect(byProduct).toEqual({ 19: 3, 1: 3 })
    expect(body.adjustments).toEqual(
      expect.arrayContaining([
        {
          productId: 19,
          name: 'Gloomhaven: Jaws of the Lion',
          issue: 'QTY_REDUCED',
          fromQty: 5,
          toQty: 3,
        },
        { productId: 1, name: 'Catan', issue: 'MERGED', fromQty: 1, toQty: 3 },
        {
          productId: 2,
          name: 'Ticket to Ride',
          issue: 'REMOVED_UNAVAILABLE',
          fromQty: 1,
          toQty: 0,
        },
      ]),
    )
    expect((await call('/cart', { cartId: guest })).status).toBe(404) // closed
    const mine = await (await call('/cart', { token: TOKEN })).json()
    expect(mine.cartId).toBe(body.cart.cartId)
  })

  it('attaches the guest cart to a newly registered account (header form)', async () => {
    const guest = await newGuest()
    await addGuest(guest, 3, 2)
    const res = await call('/auth/register', {
      method: 'POST',
      cartId: guest,
      body: {
        email: 'new@example.com',
        password: 'password123',
        firstName: 'N',
        lastName: 'U',
        shippingAddress: { street: '1 Rue', city: 'Montreal', province: 'QC', postal: 'H2X 1Y4' },
        billingSameAsShipping: true,
      },
    })
    const body = await res.json()
    expect(body.cart.lines).toHaveLength(1)
    expect(body.cart.taxProvince).toBe('QC')
    expect(body.adjustments).toEqual([])
  })
})

describe('checkout mock handler', () => {
  it('requires auth and an Idempotency-Key', async () => {
    const anon = await call('/checkout', {
      method: 'POST',
      key: crypto.randomUUID(),
      body: savedCheckout(0),
    })
    expect(anon.status).toBe(401)
    const noKey = await call('/checkout', { method: 'POST', token: TOKEN, body: savedCheckout(0) })
    expect(noKey.status).toBe(400)
  })

  it('CART_EMPTY on an empty cart', async () => {
    const res = await checkout(savedCheckout(0))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('CART_EMPTY')
  })

  it('places the order: snapshot, tax for shipping province, stock down, cart emptied, history', async () => {
    const cart = await (await addUser(1, 2)).json()
    const res = await checkout({
      ...savedCheckout(cart.totalCents),
      shipping: {
        useSaved: false,
        address: { street: '1 Rue', city: 'Montreal', province: 'QC', postal: 'h2x1y4' },
      },
    })
    expect(res.status).toBe(201)
    const order = await res.json()
    expect(order).toMatchObject({
      orderNumber: 'FGN-100043',
      status: 'PLACED',
      userId: 1,
      cardBrand: 'VISA',
      cardLast4: '4242',
      taxProvince: 'QC',
      taxRateBps: 1498,
      subtotalCents: 10998,
      taxCents: 1648, // 1647.5 + rounding: 10998 * 0.1498 = 1647.5 -> 1648 (half-up)
    })
    expect(order.totalCents).toBe(10998 + 1648)
    expect(order.transactionId).toMatch(/^txn_[0-9a-f-]{36}$/)
    expect(order.items[0]).toMatchObject({ nameSnapshot: 'Catan', skuSnapshot: 'g001', qty: 2 })
    expect(order.shippingAddress.postal).toBe('H2X 1Y4')
    expect(findProduct(1)!.stock).toBe(32)
    expect((await (await call('/cart', { token: TOKEN })).json()).lines).toEqual([])
    const list = await (await call('/me/orders', { token: TOKEN })).json()
    expect(list.items[0]).toMatchObject({ orderNumber: 'FGN-100043', itemCount: 2 })
    // saveAsDefault was false: saved address untouched.
    expect((await (await call('/me', { token: TOKEN })).json()).shippingAddress.province).toBe('ON')
  })

  it('is idempotent: the same key returns the same order and charges/decrements once', async () => {
    const cart = await (await addUser(1, 1)).json()
    const key = crypto.randomUUID()
    const first = await checkout(savedCheckout(cart.totalCents), key)
    const second = await checkout(savedCheckout(cart.totalCents), key)
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(await second.json()).toEqual(await first.json())
    expect(findProduct(1)!.stock).toBe(33)
    expect(paymentAttempts()).toBe(1)
    const list = await (await call('/me/orders', { token: TOKEN })).json()
    expect(list.totalItems).toBe(4)
  })

  it('PRICE_CHANGED carries the re-priced cart; nothing is charged', async () => {
    const cart = await (await addUser(1, 1)).json()
    findProduct(1)!.priceCents = 5999
    const res = await checkout(savedCheckout(cart.totalCents))
    expect(res.status).toBe(409)
    const err = await res.json()
    expect(err.code).toBe('PRICE_CHANGED')
    expect(err.cart.lines[0].unitPriceCents).toBe(5999)
    expect(err.cart.totalCents).toBe(5999 + 780)
    expect(paymentAttempts()).toBe(0)
    expect((await checkout(savedCheckout(err.cart.totalCents))).status).toBe(201)
  })

  it('INSUFFICIENT_STOCK lists each product and charges nothing', async () => {
    await addUser(19, 3)
    await addUser(1, 2)
    findProduct(19)!.stock = 1
    findProduct(1)!.stock = 1
    const res = await checkout(savedCheckout(0))
    expect(res.status).toBe(409)
    const err = await res.json()
    expect(err.code).toBe('INSUFFICIENT_STOCK')
    expect(err.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ productId: 19, requested: 3, available: 1 }),
        expect.objectContaining({ productId: 1, requested: 2, available: 1 }),
      ]),
    )
    expect(paymentAttempts()).toBe(0)
  })

  it('PRODUCT_UNAVAILABLE when a line is no longer sellable', async () => {
    const cart = await (await addUser(1, 1)).json()
    findProduct(1)!.active = false
    const res = await checkout(savedCheckout(cart.totalCents))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('PRODUCT_UNAVAILABLE')
  })

  it('declines a card ending 0002 with the exact message, changing nothing', async () => {
    const cart = await (await addUser(1, 1)).json()
    const res = await checkout({
      ...savedCheckout(cart.totalCents),
      payment: {
        useSaved: false,
        card: {
          number: '4000000000000002',
          holder: 'A B',
          expMonth: 12,
          expYear: 2031,
          cvv: '123',
        },
      },
    })
    expect(res.status).toBe(402)
    const err = await res.json()
    expect(err).toMatchObject({
      code: 'PAYMENT_DECLINED',
      message: 'Credit Card Authorization Failed.',
    })
    expect(findProduct(1)!.stock).toBe(34)
    expect((await (await call('/cart', { token: TOKEN })).json()).lines).toHaveLength(1)
  })

  it('declines every 3rd authorization attempt when the periodic rule is on', async () => {
    setPeriodicDecline(true)
    const outcomes: number[] = []
    for (let i = 0; i < 4; i++) {
      const cart = await (await addUser(8, 1)).json()
      outcomes.push((await checkout(savedCheckout(cart.totalCents))).status)
    }
    // 3rd attempt overall is declined (cart kept); the 4th goes through.
    expect(outcomes).toEqual([201, 201, 402, 201])
    expect(paymentAttempts()).toBe(4)
  })

  it('saveAsDefault replaces the saved card and address', async () => {
    const cart = await (await addUser(1, 1)).json()
    const res = await checkout({
      ...savedCheckout(cart.totalCents),
      shipping: {
        useSaved: false,
        address: { street: '9 Pine', city: 'Calgary', province: 'AB', postal: 'T2P 1J9' },
      },
      payment: {
        useSaved: false,
        card: {
          number: '5555555555554444',
          holder: 'A B',
          expMonth: 12,
          expYear: 2031,
          cvv: '123',
        },
      },
      saveAsDefault: true,
    })
    expect(res.status).toBe(201)
    const me = await (await call('/me', { token: TOKEN })).json()
    expect(me.shippingAddress.province).toBe('AB')
    expect(me.card).toMatchObject({ brand: 'MASTERCARD', last4: '4444' })
  })

  it('validates a bad new card with field-level details', async () => {
    const cart = await (await addUser(1, 1)).json()
    const res = await checkout({
      ...savedCheckout(cart.totalCents),
      payment: {
        useSaved: false,
        card: { number: '4242424242424241', holder: 'A', expMonth: 12, expYear: 2031, cvv: '123' },
      },
    })
    expect(res.status).toBe(400)
    expect((await res.json()).details[0].field).toBe('payment.card.number')
  })
})
