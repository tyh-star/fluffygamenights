import type { components } from '../api/schema'
import fixtures from '../../../contracts/fixtures/products.json'

type Address = components['schemas']['Address']
type CardSummary = components['schemas']['CardSummary']
type Me = components['schemas']['Me']
type Order = components['schemas']['Order']
type OrderItem = components['schemas']['OrderItem']
type OrderSummary = components['schemas']['OrderSummary']
type OrderSummaryPage = components['schemas']['OrderSummaryPage']
type Product = components['schemas']['Product']

const products = fixtures as unknown as Product[]

export interface UserRecord {
  id: number
  email: string
  password: string
  firstName: string
  lastName: string
  role: Me['role']
  shippingAddress: Address | null
  billingAddress: Address | null
  billingSameAsShipping: boolean
  card: CardSummary | null
}

export const DEMO_EMAIL = 'demo@fgn.local'
export const DEMO_PASSWORD = 'password123'
export const ADMIN_EMAIL = 'admin@fgn.local'
export const ADMIN_PASSWORD = 'admin1234'

/** Ontario tax, basis points (matches the checkout tax table's ON rate). */
const ON_TAX_BPS = 1300

const tokenFor = (userId: number) => `mock-token-${userId}`

const torontoAddress: Address = {
  street: '100 Queen St W',
  city: 'Toronto',
  province: 'ON',
  postal: 'M5H 2N2',
  phone: '416-555-0100',
}

function seedUsers(): UserRecord[] {
  return [
    {
      id: 1,
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      firstName: 'Demo',
      lastName: 'Customer',
      role: 'CUSTOMER',
      shippingAddress: { ...torontoAddress },
      billingAddress: null,
      billingSameAsShipping: true,
      card: { brand: 'VISA', last4: '4242', expMonth: 8, expYear: 2028 },
    },
    {
      id: 2,
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      firstName: 'Ada',
      lastName: 'Admin',
      role: 'ADMIN',
      shippingAddress: { ...torontoAddress, street: '4700 Keele St', postal: 'M3J 1P3' },
      billingAddress: null,
      billingSameAsShipping: true,
      card: null,
    },
  ]
}

function line(
  productId: number,
  qty: number,
  extra: { discountCents?: number; bundleGroupId?: string } = {},
): OrderItem {
  const p = products.find((x) => x.id === productId)
  if (!p) throw new Error(`fixture product ${productId} missing`)
  return {
    productId,
    skuSnapshot: p.sku,
    nameSnapshot: p.name,
    unitPriceCents: p.priceCents,
    qty,
    discountCents: extra.discountCents ?? 0,
    bundleGroupId: extra.bundleGroupId ?? null,
  }
}

function makeOrder(
  base: Pick<Order, 'id' | 'orderNumber' | 'userId' | 'status' | 'createdAt' | 'transactionId'>,
  items: OrderItem[],
  address: Address,
  card: CardSummary,
): Order {
  const subtotalCents = items.reduce((n, i) => n + i.unitPriceCents * i.qty, 0)
  const discountCents = items.reduce((n, i) => n + i.discountCents, 0)
  const taxCents = Math.round(((subtotalCents - discountCents) * ON_TAX_BPS) / 10_000)
  return {
    ...base,
    shippingAddress: address,
    billingAddress: address,
    cardBrand: card.brand,
    cardLast4: card.last4,
    items,
    subtotalCents,
    discountCents,
    taxProvince: address.province,
    taxRateBps: ON_TAX_BPS,
    taxCents,
    totalCents: subtotalCents - discountCents + taxCents,
  }
}

function seedOrders(): Order[] {
  const card: CardSummary = { brand: 'VISA', last4: '4242', expMonth: 8, expYear: 2028 }
  return [
    makeOrder(
      {
        id: 1,
        orderNumber: 'FGN-100040',
        userId: 1,
        status: 'DELIVERED',
        createdAt: '2026-10-14T15:20:00Z',
        transactionId: 'txn_mock_100040',
      },
      [line(1, 1), line(2, 1)],
      torontoAddress,
      card,
    ),
    makeOrder(
      {
        id: 2,
        orderNumber: 'FGN-100041',
        userId: 1,
        status: 'SHIPPED',
        createdAt: '2026-11-02T18:05:00Z',
        transactionId: 'txn_mock_100041',
      },
      [
        line(5, 1, { bundleGroupId: 'bundle-1' }),
        line(6, 2, { bundleGroupId: 'bundle-1', discountCents: 500 }),
      ],
      torontoAddress,
      card,
    ),
    // 02:30Z is still Nov 27 in Toronto: exercises the time-zone formatting.
    makeOrder(
      {
        id: 3,
        orderNumber: 'FGN-100042',
        userId: 1,
        status: 'PLACED',
        createdAt: '2026-11-28T02:30:00Z',
        transactionId: 'txn_mock_100042',
      },
      [line(4, 1)],
      torontoAddress,
      card,
    ),
  ]
}

let users = seedUsers()
let orders = seedOrders()
let nextUserId = 3
let nextOrderId = 4
/** Idempotency-Key -> order, per user (`<userId>:<key>`). */
let idempotent = new Map<string, Order>()

/** Restore the seed data (call from test setup so tests don't leak state). */
export function resetAuthDb() {
  users = seedUsers()
  orders = seedOrders()
  nextUserId = 3
  nextOrderId = 4
  idempotent = new Map()
}

/** For the admin handlers. */
export const allUsers = () => users
export const allOrders = () => orders

export const findUserByEmail = (email: string) =>
  users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())

export function createUser(data: Omit<UserRecord, 'id' | 'role'>): UserRecord {
  const user: UserRecord = { ...data, id: nextUserId++, role: 'CUSTOMER' }
  users.push(user)
  return user
}

export { tokenFor }

/** Resolve the user for an `Authorization: Bearer mock-token-<id>` header. */
export function userFromAuthHeader(header: string | null): UserRecord | undefined {
  const match = /^Bearer mock-token-(\d+)$/.exec(header ?? '')
  if (!match) return undefined
  return users.find((u) => u.id === Number(match[1]))
}

export function toMe(u: UserRecord): Me {
  return {
    id: u.id,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    role: u.role,
    shippingAddress: u.shippingAddress,
    billingAddress: u.billingAddress,
    billingSameAsShipping: u.billingSameAsShipping,
    card: u.card,
  }
}

export function listOrders(userId: number, page: number, size: number): OrderSummaryPage {
  const mine = orders
    .filter((o) => o.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
  const items: OrderSummary[] = mine.slice(page * size, page * size + size).map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    createdAt: o.createdAt,
    itemCount: o.items.reduce((n, i) => n + i.qty, 0),
    totalCents: o.totalCents,
  }))
  return {
    items,
    page,
    size,
    totalItems: mine.length,
    totalPages: Math.ceil(mine.length / size),
  }
}

/** Only returns the order if it belongs to `userId` (others look like 404). */
export const getOrder = (userId: number, id: number) =>
  orders.find((o) => o.id === id && o.userId === userId)

export const findIdempotentOrder = (userId: number, key: string) =>
  idempotent.get(`${userId}:${key}`)

export interface NewOrder {
  userId: number
  shippingAddress: Address
  billingAddress: Address
  card: CardSummary
  items: OrderItem[]
  discountCents: number
  taxRateBps: number
  taxCents: number
}

/** Appends a PLACED order to the user's history and remembers it under the idempotency key. */
export function addOrder(input: NewOrder, idempotencyKey: string): Order {
  const id = nextOrderId++
  const subtotalCents = input.items.reduce((n, i) => n + i.unitPriceCents * i.qty, 0)
  const order: Order = {
    id,
    // Seed orders are FGN-100040..42 (ids 1..3), so numbers continue from there.
    orderNumber: `FGN-${100039 + id}`,
    userId: input.userId,
    status: 'PLACED',
    createdAt: new Date().toISOString(),
    shippingAddress: input.shippingAddress,
    billingAddress: input.billingAddress,
    cardBrand: input.card.brand,
    cardLast4: input.card.last4,
    transactionId: `txn_${crypto.randomUUID()}`,
    items: input.items,
    subtotalCents,
    discountCents: input.discountCents,
    taxProvince: input.shippingAddress.province,
    taxRateBps: input.taxRateBps,
    taxCents: input.taxCents,
    totalCents: subtotalCents - input.discountCents + input.taxCents,
  }
  orders.push(order)
  idempotent.set(`${input.userId}:${idempotencyKey}`, order)
  return order
}
