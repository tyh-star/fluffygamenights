import { http, HttpResponse } from 'msw'
import type { components } from '../../api/schema'
import { allOrders, allUsers, toMe, userFromAuthHeader } from '../authDb'
import { allProducts, findProduct } from '../db'
import { apiError, unauthenticated } from './common'

type Product = components['schemas']['Product']

/** Mirrors backend/README.md's admin endpoints, close enough for UI work and tests. */
const guard = (request: Request) => {
  const user = userFromAuthHeader(request.headers.get('Authorization'))
  if (!user) return unauthenticated()
  return user.role === 'ADMIN' ? null : apiError(403, 'FORBIDDEN', 'Administrators only')
}

const params = (request: Request) => new URL(request.url).searchParams

function paged<T>(request: Request, all: T[]) {
  const page = Number(params(request).get('page') ?? 0)
  const size = Number(params(request).get('size') ?? 20)
  return HttpResponse.json({
    items: all.slice(page * size, page * size + size),
    page,
    size,
    totalItems: all.length,
    totalPages: Math.ceil(all.length / size),
  })
}

const matches = (q: string | null, ...fields: string[]) =>
  fields.some((f) => f.toLowerCase().includes((q ?? '').toLowerCase()))

export const adminHandlers = [
  http.get('/api/admin/orders', ({ request }) => {
    const denied = guard(request)
    if (denied) return denied
    const sp = params(request)
    const sales = allOrders()
      .filter((o) => !sp.get('customerId') || o.userId === Number(sp.get('customerId')))
      .filter(
        (o) =>
          !sp.get('productId') || o.items.some((i) => i.productId === Number(sp.get('productId'))),
      )
      .filter((o) => !sp.get('from') || o.createdAt.slice(0, 10) >= sp.get('from')!)
      .filter((o) => !sp.get('to') || o.createdAt.slice(0, 10) <= sp.get('to')!)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => {
        const u = allUsers().find((x) => x.id === o.userId)!
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          status: o.status,
          createdAt: o.createdAt,
          itemCount: o.items.reduce((n, i) => n + i.qty, 0),
          totalCents: o.totalCents,
          userId: u.id,
          customerName: `${u.firstName} ${u.lastName}`,
          customerEmail: u.email,
        }
      })
    return paged(request, sales)
  }),

  http.get('/api/admin/orders/:id', ({ request, params: p }) => {
    const order = allOrders().find((o) => o.id === Number(p.id))
    return (
      guard(request) ??
      (order ? HttpResponse.json(order) : apiError(404, 'NOT_FOUND', 'Order not found'))
    )
  }),

  http.get('/api/admin/customers', ({ request }) => {
    const q = params(request).get('q')
    const found = allUsers().filter(
      (u) => u.role === 'CUSTOMER' && matches(q, u.email, `${u.firstName} ${u.lastName}`),
    )
    return guard(request) ?? paged(request, found.map(toMe))
  }),

  http.get('/api/admin/customers/:id', ({ request, params: p }) => {
    const user = allUsers().find((u) => u.id === Number(p.id) && u.role === 'CUSTOMER')
    return (
      guard(request) ??
      (user ? HttpResponse.json(toMe(user)) : apiError(404, 'NOT_FOUND', 'Customer not found'))
    )
  }),

  http.put('/api/admin/customers/:id', async ({ request, params: p }) => {
    const denied = guard(request)
    if (denied) return denied
    const user = allUsers().find((u) => u.id === Number(p.id))!
    const { card: _card, ...changes } = (await request.json()) as Record<string, unknown>
    Object.assign(user, changes)
    return HttpResponse.json(toMe(user))
  }),

  http.get('/api/admin/products', ({ request }) => {
    const q = params(request).get('q')
    const found = allProducts()
      .filter((p) => matches(q, p.name, p.brand, p.sku))
      .sort((a, b) => a.name.localeCompare(b.name))
    return guard(request) ?? paged(request, found)
  }),

  http.post('/api/admin/products', async ({ request }) => {
    const denied = guard(request)
    if (denied) return denied
    const body = (await request.json()) as Product
    if (allProducts().some((p) => p.sku === body.sku)) {
      return apiError(409, 'SKU_TAKEN', 'That SKU is already in use')
    }
    const product = { ...allProducts()[0], ...body, id: allProducts().length + 1 }
    allProducts().push(product)
    return HttpResponse.json(product, { status: 201 })
  }),

  http.patch('/api/admin/products/:id/stock', async ({ request, params: p }) => {
    const denied = guard(request)
    if (denied) return denied
    const product = findProduct(Number(p.id))!
    const { delta } = (await request.json()) as { delta: number }
    if (product.stock + delta < 0) {
      return HttpResponse.json(
        {
          code: 'INSUFFICIENT_STOCK',
          message: `Only ${product.stock} in stock`,
          details: [
            { productId: product.id, issue: 'insufficient stock', available: product.stock },
          ],
        },
        { status: 409 },
      )
    }
    product.stock += delta
    return HttpResponse.json(product)
  }),

  http.get('/api/admin/inventory/history', ({ request }) => {
    const id = params(request).get('productId')
    const events = allProducts()
      .filter((p) => !id || p.id === Number(id))
      .map((p) => ({
        id: p.id,
        productId: p.id,
        sku: p.sku,
        name: p.name,
        delta: p.stock,
        stockAfter: p.stock,
        reason: 'INITIAL',
        actorEmail: null,
        orderNumber: null,
        createdAt: '2026-10-01T16:00:00Z',
      }))
    return guard(request) ?? paged(request, events)
  }),
]
