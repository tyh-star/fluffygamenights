import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiUrl, authHeaders, unwrap } from '../../api/client'
import type { components } from '../../api/schema'
import { ME_KEY, type Me, type Order, type OrderSummary, type UpdateMeRequest } from '../auth/api'

export type Product = components['schemas']['Product']

// The admin endpoints are described in backend/README.md, not in the OpenAPI contract,
// so their types live here.
export interface Page<T> {
  items: T[]
  page: number
  size: number
  totalItems: number
  totalPages: number
}

export interface Sale extends OrderSummary {
  userId: number
  customerName: string
  customerEmail: string
}

export interface InventoryEvent {
  id: number
  productId: number
  sku: string
  name: string
  delta: number
  stockAfter: number
  reason: 'INITIAL' | 'SALE' | 'ADJUSTMENT'
  actorEmail: string | null
  orderNumber: string | null
  createdAt: string
}

export interface NewProduct {
  sku: string
  name: string
  description: string
  category: string
  brand: string
  priceCents: number
  stock: number
}

export interface SalesFilter {
  customerId: string
  productId: string
  from: string
  to: string
}

/** Under the 'me' prefix so signing out also clears everything an administrator loaded. */
const ADMIN_KEY = [...ME_KEY, 'admin'] as const

function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  return unwrap<T>(
    (async () => {
      const response = await fetch(apiUrl(`/admin${path}`), {
        method,
        headers: { ...authHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      })
      const json: unknown = await response.json().catch(() => ({}))
      return response.ok ? { data: json as T, response } : { error: json, response }
    })(),
  )
}

/** Builds a query string, leaving out empty values. */
function query(params: Record<string, string | number>): string {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value !== '') search.set(name, String(value))
  }
  return `?${search}`
}

function usePage<T>(path: string, params: Record<string, string | number>) {
  return useQuery({
    queryKey: [...ADMIN_KEY, path, params],
    queryFn: () => request<Page<T>>('GET', path + query(params)),
    placeholderData: keepPreviousData,
  })
}

/** Every page of a list, for filter menus. */
function useAll<T>(path: string) {
  return useQuery({
    queryKey: [...ADMIN_KEY, path, 'all'],
    queryFn: async () => {
      const items: T[] = []
      for (let page = 0, pages = 1; page < pages; page++) {
        const result = await request<Page<T>>('GET', path + query({ page, size: 48 }))
        items.push(...result.items)
        pages = result.totalPages
      }
      return items
    },
  })
}

export const useSales = (filter: SalesFilter, page: number) =>
  usePage<Sale>('/orders', { ...filter, page, size: 20 })
export const useCustomers = (q: string, page: number) =>
  usePage<Me>('/customers', { q, page, size: 20 })
export const useInventory = (q: string, page: number) =>
  usePage<Product>('/products', { q, page, size: 20 })
export const useInventoryHistory = (productId: string, page: number) =>
  usePage<InventoryEvent>('/inventory/history', { productId, page, size: 20 })
export const useAllCustomers = () => useAll<Me>('/customers')
export const useAllProducts = () => useAll<Product>('/products')

export function useAdminOrder(id: number) {
  return useQuery({
    queryKey: [...ADMIN_KEY, 'order', id],
    queryFn: () => request<Order>('GET', `/orders/${id}`),
    enabled: Number.isInteger(id),
  })
}

export function useCustomer(id: number) {
  return useQuery({
    queryKey: [...ADMIN_KEY, 'customer', id],
    queryFn: () => request<Me>('GET', `/customers/${id}`),
    enabled: Number.isInteger(id),
  })
}

/** Any admin change reloads the admin lists; stock and new products also show in the shop. */
function useAdminMutation<V, T>(mutationFn: (variables: V) => Promise<T>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
        queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] }),
      ]),
  })
}

export const useUpdateCustomer = (id: number) =>
  useAdminMutation((body: UpdateMeRequest) => request<Me>('PUT', `/customers/${id}`, body))
export const useChangeStock = () =>
  useAdminMutation(({ id, delta }: { id: number; delta: number }) =>
    request<Product>('PATCH', `/products/${id}/stock`, { delta }),
  )
export const useAddProduct = () =>
  useAdminMutation((body: NewProduct) => request<Product>('POST', '/products', body))
