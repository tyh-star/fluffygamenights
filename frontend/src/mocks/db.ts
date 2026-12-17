import type { components } from '../api/schema'
import fixtures from '../../../contracts/fixtures/products.json'

type Product = components['schemas']['Product']
type ProductPage = components['schemas']['ProductPage']
type Category = components['schemas']['Category']
type Brand = components['schemas']['Brand']

// The fixture file is the shared source of truth with the backend seed.
// JSON imports widen enums to string, hence the cast. The working copy is mutable
// (checkout decrements stock) and restored by resetCatalogDb().
const seedProducts = () => structuredClone(fixtures) as unknown as Product[]
let products = seedProducts()

/** Restore the fixture data (call from test setup so tests don't leak stock/price changes). */
export function resetCatalogDb() {
  products = seedProducts()
}

/** Any product by id, active or not; the returned object is the live record. */
export const findProduct = (id: number): Product | undefined => products.find((p) => p.id === id)

/** Every product, active or not, for the admin handlers. */
export const allProducts = () => products

/** Adjust stock in place (negative to sell). Never goes below zero. */
export function adjustStock(id: number, delta: number) {
  const p = findProduct(id)
  if (p) p.stock = Math.max(0, p.stock + delta)
}

export const CATEGORY_NAMES: Record<string, string> = {
  classics: 'Classics',
  strategy: 'Strategy',
  party: 'Party',
  family: 'Family',
  cooperative: 'Cooperative',
  'two-player': 'Two-Player',
  'card-games': 'Card Games',
}

export type SortKey = 'price_asc' | 'price_desc' | 'name_asc' | 'name_desc'

export interface ListParams {
  q?: string
  category?: string
  brand?: string
  mechanic?: string
  sort?: SortKey
  page?: number
  size?: number
}

const active = () => products.filter((p) => p.active)
const byName = (a: Product, b: Product) => a.name.localeCompare(b.name) || a.id - b.id

export function listProducts(params: ListParams = {}): ProductPage {
  const { q, category, brand, mechanic, sort = 'name_asc' } = params
  const size = Math.min(Math.max(params.size ?? 12, 1), 48)
  const page = Math.max(params.page ?? 0, 0)

  let items = active()
  const term = q?.trim().toLowerCase()
  if (term) {
    items = items.filter((p) =>
      [p.name, p.description, p.brand, ...p.mechanics].some((s) => s.toLowerCase().includes(term)),
    )
  }
  if (category) items = items.filter((p) => p.category === category)
  if (brand) items = items.filter((p) => p.brand === brand)
  if (mechanic) {
    const m = mechanic.toLowerCase()
    items = items.filter((p) => p.mechanics.some((x) => x.toLowerCase() === m))
  }

  // Every comparator ends with id ascending so paging is stable.
  const cmp: Record<SortKey, (a: Product, b: Product) => number> = {
    price_asc: (a, b) => a.priceCents - b.priceCents || a.id - b.id,
    price_desc: (a, b) => b.priceCents - a.priceCents || a.id - b.id,
    name_asc: byName,
    name_desc: (a, b) => b.name.localeCompare(a.name) || a.id - b.id,
  }
  items = [...items].sort(cmp[sort] ?? cmp.name_asc)

  const totalItems = items.length
  return {
    items: items.slice(page * size, page * size + size),
    page,
    size,
    totalItems,
    totalPages: Math.ceil(totalItems / size),
  }
}

export function getProduct(id: number): Product | undefined {
  return active().find((p) => p.id === id)
}

export function bestsellers(limit = 8): Product[] {
  return [...active()]
    .sort((a, b) => b.reviewCount - a.reviewCount || a.name.localeCompare(b.name))
    .slice(0, limit)
}

export function categories(): Category[] {
  const counts = new Map<string, number>()
  for (const p of active()) counts.set(p.category, (counts.get(p.category) ?? 0) + 1)
  return Object.entries(CATEGORY_NAMES)
    .map(([slug, name]) => ({ slug, name, count: counts.get(slug) ?? 0 }))
    .filter((c) => c.count > 0)
}

export function brands(): Brand[] {
  const counts = new Map<string, number>()
  for (const p of active()) counts.set(p.brand, (counts.get(p.brand) ?? 0) + 1)
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
