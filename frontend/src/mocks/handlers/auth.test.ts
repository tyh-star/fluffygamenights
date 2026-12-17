import { apiUrl } from '../../api/client'

function call(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  return fetch(apiUrl(path), {
    method: init.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
}

const address = { street: '1 Main', city: 'Toronto', province: 'ON', postal: 'm5h2n2' }
const registerBody = (card?: unknown) => ({
  email: 'Fresh@Example.com',
  password: 'password123',
  firstName: 'Fresh',
  lastName: 'User',
  shippingAddress: address,
  billingSameAsShipping: true,
  card,
})

describe('auth mock handlers', () => {
  it('requires a valid token on protected endpoints', async () => {
    for (const path of ['/me', '/me/orders', '/me/orders/1']) {
      expect((await call(path)).status).toBe(401)
      const bad = await call(path, { token: 'mock-token-999' })
      expect(bad.status).toBe(401)
      expect((await bad.json()).code).toBe('UNAUTHENTICATED')
    }
    expect((await call('/me/password', { method: 'PUT', body: {} })).status).toBe(401)
  })

  it('registers with a Mastercard, keeping only the summary, and normalizes data', async () => {
    const res = await call('/auth/register', {
      method: 'POST',
      body: registerBody({ number: '5555555555554444', expMonth: 12, expYear: 2031, cvv: '123' }),
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.token).toMatch(/^mock-token-\d+$/)
    expect(body.adjustments).toEqual([])
    expect(body.cart).toMatchObject({ lines: [], bundles: [], totalCents: 0 })
    expect(body.cart.cartId).toMatch(/^[0-9a-f-]{36}$/)
    expect(body.user.email).toBe('fresh@example.com')
    expect(body.user.shippingAddress.postal).toBe('M5H 2N2')
    expect(body.user.card).toEqual({
      brand: 'MASTERCARD',
      last4: '4444',
      expMonth: 12,
      expYear: 2031,
    })
    expect(JSON.stringify(body)).not.toContain('5555555555554444')

    const me = await call('/me', { token: body.token })
    expect(me.status).toBe(200)
    expect(await me.text()).not.toMatch(/cvv|5555555555554444/)
  })

  it('detects Visa and Amex', async () => {
    const visa = await call('/auth/register', {
      method: 'POST',
      body: registerBody({ number: '4242424242424242', expMonth: 1, expYear: 2031, cvv: '123' }),
    })
    expect((await visa.json()).user.card.brand).toBe('VISA')
    const amex = await call('/auth/register', {
      method: 'POST',
      body: {
        ...registerBody({ number: '378282246310005', expMonth: 1, expYear: 2031, cvv: '1234' }),
        email: 'amex@example.com',
      },
    })
    expect((await amex.json()).user.card.brand).toBe('AMEX')
  })

  it('rejects a card failing the Luhn check with field card.number', async () => {
    const res = await call('/auth/register', {
      method: 'POST',
      body: registerBody({ number: '4242424242424241', expMonth: 12, expYear: 2031, cvv: '123' }),
    })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.code).toBe('VALIDATION_ERROR')
    expect(body.details).toEqual([{ field: 'card.number', issue: 'invalid card number' }])
  })

  it('requires billingAddress when not the same as shipping', async () => {
    const res = await call('/auth/register', {
      method: 'POST',
      body: { ...registerBody(), billingSameAsShipping: false },
    })
    expect(res.status).toBe(400)
    expect((await res.json()).details[0].field).toBe('billingAddress')
  })

  it('rejects duplicate emails case-insensitively', async () => {
    const res = await call('/auth/register', {
      method: 'POST',
      body: { ...registerBody(), email: 'DEMO@fgn.local' },
    })
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('EMAIL_TAKEN')
  })

  it('logs in and rejects bad credentials', async () => {
    const ok = await call('/auth/login', {
      method: 'POST',
      body: { email: 'demo@fgn.local', password: 'password123' },
    })
    expect(ok.status).toBe(200)
    expect((await ok.json()).user.role).toBe('CUSTOMER')
    const bad = await call('/auth/login', {
      method: 'POST',
      body: { email: 'demo@fgn.local', password: 'wrong' },
    })
    expect(bad.status).toBe(401)
    expect((await bad.json()).code).toBe('INVALID_CREDENTIALS')
  })

  it('keeps the existing card when PUT /me omits it', async () => {
    const res = await call('/me', {
      method: 'PUT',
      token: 'mock-token-1',
      body: {
        firstName: 'Changed',
        lastName: 'Name',
        shippingAddress: address,
        billingSameAsShipping: true,
      },
    })
    expect(res.status).toBe(200)
    const me = await res.json()
    expect(me.firstName).toBe('Changed')
    expect(me.card.last4).toBe('4242')
  })

  it('pages orders newest first and validates paging params', async () => {
    const res = await call('/me/orders?page=1&size=2', { token: 'mock-token-1' })
    const body = await res.json()
    expect(body).toMatchObject({ page: 1, size: 2, totalItems: 3, totalPages: 2 })
    expect(body.items.map((o: { orderNumber: string }) => o.orderNumber)).toEqual(['FGN-100040'])
    expect((await call('/me/orders?size=0', { token: 'mock-token-1' })).status).toBe(400)
  })

  it('hides other users orders behind 404', async () => {
    expect((await call('/me/orders/1', { token: 'mock-token-2' })).status).toBe(404)
    expect((await call('/me/orders/1', { token: 'mock-token-1' })).status).toBe(200)
  })

  it('changes password only with the right current password', async () => {
    const bad = await call('/me/password', {
      method: 'PUT',
      token: 'mock-token-1',
      body: { currentPassword: 'nope', newPassword: 'another-one' },
    })
    expect(bad.status).toBe(400)
    expect((await bad.json()).details[0].field).toBe('currentPassword')
    const ok = await call('/me/password', {
      method: 'PUT',
      token: 'mock-token-1',
      body: { currentPassword: 'password123', newPassword: 'another-one' },
    })
    expect(ok.status).toBe(204)
  })
})
