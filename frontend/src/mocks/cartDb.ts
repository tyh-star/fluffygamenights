import type { components } from '../api/schema'
import { findProduct } from './db'

type Cart = components['schemas']['Cart']
type CartLine = components['schemas']['CartLine']
type CartAdjustment = components['schemas']['CartAdjustment']
type ErrorDetail = components['schemas']['ErrorDetail']

/** Province tax rates in basis points (the team's shared table). */
export const TAX_BPS: Record<string, number> = {
  AB: 500,
  BC: 1200,
  MB: 1200,
  NB: 1500,
  NL: 1500,
  NS: 1400,
  NT: 500,
  NU: 500,
  ON: 1300,
  PE: 1500,
  QC: 1498,
  SK: 1100,
  YT: 500,
}

/** Cart estimate province for guests and for users with no saved shipping address. */
export const DEFAULT_TAX_PROVINCE = 'ON'

/** round-half-up(rate(province) × base), in cents. */
export const taxCents = (province: string, baseCents: number) =>
  Math.floor(((TAX_BPS[province] ?? TAX_BPS[DEFAULT_TAX_PROVINCE]) * baseCents + 5000) / 10_000)

/** Mock bundle rule (the real builder is Tier 3): 10% off a bundle group's subtotal. */
const BUNDLE_DISCOUNT_PCT = 10

/** What a cart stores: product + qty (+ bundle group). Never prices. */
interface StoredLine {
  lineId: number
  productId: number
  qty: number
  bundleGroupId: string | null
}

interface StoredCart {
  cartId: string
  lines: StoredLine[]
  nextLineId: number
}

const newCart = (): StoredCart => ({ cartId: crypto.randomUUID(), lines: [], nextLineId: 1 })

/** Guest carts by id. Closed (merged) carts are deleted, so they 404 afterwards. */
let guestCarts = new Map<string, StoredCart>()
/** User carts by user id. Their uuid is never a lookup key, so it cannot be read by id alone. */
let userCarts = new Map<number, StoredCart>()

export function resetCartDb() {
  guestCarts = new Map()
  userCarts = new Map()
}

export class CartError extends Error {
  status: number
  code: string
  details: ErrorDetail[]

  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function createGuestCart(): string {
  const cart = newCart()
  guestCarts.set(cart.cartId, cart)
  return cart.cartId
}

export const guestCartExists = (cartId: string | null | undefined) =>
  !!cartId && guestCarts.has(cartId)

/** The user's cart (created lazily, empty). */
export function userCart(userId: number): StoredCart {
  let cart = userCarts.get(userId)
  if (!cart) {
    cart = newCart()
    userCarts.set(userId, cart)
  }
  return cart
}

/** Handle for a cart owner: either a guest cart id or a user id. */
export type CartOwner = { guestCartId: string } | { userId: number }

export function findCart(owner: CartOwner): StoredCart {
  if ('userId' in owner) return userCart(owner.userId)
  const cart = guestCarts.get(owner.guestCartId)
  if (!cart) throw new CartError(404, 'NOT_FOUND', 'Cart not found')
  return cart
}

const sumQty = (cart: StoredCart, productId: number, exceptLineId?: number) =>
  cart.lines
    .filter((l) => l.productId === productId && l.lineId !== exceptLineId)
    .reduce((n, l) => n + l.qty, 0)

/** Soft stock check across every line of the product. */
function assertStock(productId: number, requested: number) {
  const product = findProduct(productId)
  if (!product) throw new CartError(404, 'NOT_FOUND', 'Product not found')
  if (!product.active) {
    throw new CartError(409, 'PRODUCT_UNAVAILABLE', `${product.name} is no longer available`, [
      { productId, issue: 'product unavailable' },
    ])
  }
  if (requested > product.stock) {
    throw new CartError(409, 'INSUFFICIENT_STOCK', `Only ${product.stock} left`, [
      { productId, issue: 'insufficient stock', requested, available: product.stock },
    ])
  }
}

export function addItem(cart: StoredCart, productId: number, qty: number) {
  assertStock(productId, sumQty(cart, productId) + qty)
  const existing = cart.lines.find((l) => l.productId === productId && l.bundleGroupId === null)
  if (existing) existing.qty += qty
  else cart.lines.push({ lineId: cart.nextLineId++, productId, qty, bundleGroupId: null })
}

export function setLineQty(cart: StoredCart, lineId: number, qty: number) {
  const line = cart.lines.find((l) => l.lineId === lineId)
  if (!line) throw new CartError(404, 'NOT_FOUND', 'Cart line not found')
  assertStock(line.productId, sumQty(cart, line.productId, lineId) + qty)
  line.qty = qty
}

export function removeLine(cart: StoredCart, lineId: number) {
  const i = cart.lines.findIndex((l) => l.lineId === lineId)
  if (i < 0) throw new CartError(404, 'NOT_FOUND', 'Cart line not found')
  cart.lines.splice(i, 1)
}

export function clearCart(cart: StoredCart) {
  cart.lines = []
}

/** Test helper: put a bundle (two lines sharing a group id) into a user's or guest's cart. */
export function seedBundle(owner: CartOwner, groupId: string, items: [number, number][]) {
  const cart = findCart(owner)
  for (const [productId, qty] of items) {
    cart.lines.push({ lineId: cart.nextLineId++, productId, qty, bundleGroupId: groupId })
  }
}

/** Per-product totals where stock cannot cover what the cart holds. */
export function stockProblems(cart: StoredCart): ErrorDetail[] {
  const problems: ErrorDetail[] = []
  for (const productId of new Set(cart.lines.map((l) => l.productId))) {
    const product = findProduct(productId)
    if (!product?.active) continue
    const requested = sumQty(cart, productId)
    if (requested > product.stock) {
      problems.push({
        productId,
        issue: 'insufficient stock',
        requested,
        available: product.stock,
      })
    }
  }
  return problems
}

export function unavailableProducts(cart: StoredCart): ErrorDetail[] {
  return cart.lines
    .filter((l) => !isAvailable(l.productId))
    .map((l) => ({ productId: l.productId, issue: 'product unavailable' }))
}

const isAvailable = (productId: number) => {
  const p = findProduct(productId)
  return !!p && p.active && p.stock > 0
}

/** The priced view of one line, or null when the product no longer exists. */
function priceLine(line: StoredLine): CartLine | null {
  const product = findProduct(line.productId)
  if (!product) return null
  return {
    lineId: line.lineId,
    productId: line.productId,
    name: product.name,
    imageUrl: product.imageUrl,
    unitPriceCents: product.priceCents,
    qty: line.qty,
    lineTotalCents: product.priceCents * line.qty,
    bundleGroupId: line.bundleGroupId,
    stockAvailable: product.active ? product.stock : 0,
    available: isAvailable(line.productId),
  }
}

/** Discount per bundle group (groups of 2+ available lines). */
export function bundleDiscounts(lines: CartLine[]): Map<string, number> {
  const groups = new Map<string, CartLine[]>()
  for (const l of lines) {
    if (l.bundleGroupId && l.available) {
      groups.set(l.bundleGroupId, [...(groups.get(l.bundleGroupId) ?? []), l])
    }
  }
  const discounts = new Map<string, number>()
  for (const [id, members] of groups) {
    if (members.length < 2) continue
    const subtotal = members.reduce((n, l) => n + l.lineTotalCents, 0)
    discounts.set(id, Math.floor((subtotal * BUNDLE_DISCOUNT_PCT) / 100))
  }
  return discounts
}

/**
 * Full re-pricing: the response always comes from here, never from stored prices.
 * Unavailable lines are listed but excluded from the totals.
 */
export function priceCart(cart: StoredCart, province: string = DEFAULT_TAX_PROVINCE): Cart {
  const lines = cart.lines.flatMap((l) => priceLine(l) ?? [])
  const bundleDiscounts_ = bundleDiscounts(lines)
  const subtotalCents = lines.filter((l) => l.available).reduce((n, l) => n + l.lineTotalCents, 0)
  const discountCents = [...bundleDiscounts_.values()].reduce((n, d) => n + d, 0)
  const tax = taxCents(province, subtotalCents - discountCents)
  return {
    cartId: cart.cartId,
    lines,
    bundles: [...bundleDiscounts_].map(([bundleGroupId, d]) => ({
      bundleGroupId,
      discountCents: d,
    })),
    subtotalCents,
    discountCents,
    taxEstimateCents: tax,
    taxProvince: province,
    totalCents: subtotalCents - discountCents + tax,
  }
}

/**
 * Merge a guest cart into a user's cart at login/register and close the guest cart.
 * Same-product lines add up (outside bundles), capped at stock; unavailable lines are dropped.
 */
export function mergeGuestCart(userId: number, guestCartId: string | null | undefined) {
  const target = userCart(userId)
  const adjustments: CartAdjustment[] = []
  const guest = guestCartId ? guestCarts.get(guestCartId) : undefined
  if (!guest) return { cart: target, adjustments }

  for (const line of guest.lines) {
    const product = findProduct(line.productId)
    if (!product) continue
    if (!product.active || product.stock === 0) {
      adjustments.push({
        productId: product.id,
        name: product.name,
        issue: 'REMOVED_UNAVAILABLE',
        fromQty: line.qty,
        toQty: 0,
      })
      continue
    }
    const existing = target.lines.find(
      (l) => l.productId === line.productId && l.bundleGroupId === line.bundleGroupId,
    )
    const have = sumQty(target, line.productId)
    const wanted = have + line.qty
    const qty = Math.min(wanted, product.stock)
    const added = qty - have
    if (added <= 0) {
      adjustments.push({
        productId: product.id,
        name: product.name,
        issue: 'QTY_REDUCED',
        fromQty: wanted,
        toQty: have,
      })
      continue
    }
    if (existing) existing.qty += added
    else {
      target.lines.push({
        lineId: target.nextLineId++,
        productId: line.productId,
        qty: added,
        bundleGroupId: line.bundleGroupId,
      })
    }
    if (qty < wanted) {
      adjustments.push({
        productId: product.id,
        name: product.name,
        issue: 'QTY_REDUCED',
        fromQty: wanted,
        toQty: qty,
      })
    } else if (have > 0) {
      adjustments.push({
        productId: product.id,
        name: product.name,
        issue: 'MERGED',
        fromQty: have,
        toQty: qty,
      })
    }
  }
  guestCarts.delete(guest.cartId)
  return { cart: target, adjustments }
}
