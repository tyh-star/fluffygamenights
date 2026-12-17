import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, CART_ID_KEY, TOKEN_KEY, unwrap } from '../../api/client'
import { ApiError } from '../../api/errors'
import type { components } from '../../api/schema'

export type Cart = components['schemas']['Cart']
export type CartLine = components['schemas']['CartLine']
export type CartAdjustment = components['schemas']['CartAdjustment']

export const CART_KEY = ['cart'] as const

/** What a guest with no cart yet sees: no request is made for it. */
export const emptyCartView = (): Cart => ({
  cartId: '',
  lines: [],
  bundles: [],
  subtotalCents: 0,
  discountCents: 0,
  taxEstimateCents: 0,
  taxProvince: null,
  totalCents: 0,
})

const isSignedIn = () => localStorage.getItem(TOKEN_KEY) !== null

/** Total units across all lines (what the header badge shows). */
export const cartQty = (cart: Cart | undefined) =>
  cart ? cart.lines.reduce((n, l) => n + l.qty, 0) : 0

/** Signed-in: cart endpoints use the token. Guest: the X-Cart-Id header (see authHeaders). */
async function fetchCart(): Promise<Cart> {
  if (!isSignedIn() && !localStorage.getItem(CART_ID_KEY)) return emptyCartView()
  try {
    return await unwrap(api.GET('/cart'))
  } catch (e) {
    // Stale guest cart (expired, or closed by a login elsewhere): forget it.
    if (!isSignedIn() && e instanceof ApiError && e.status === 404) {
      localStorage.removeItem(CART_ID_KEY)
      return emptyCartView()
    }
    throw e
  }
}

export function useCart() {
  return useQuery({ queryKey: CART_KEY, queryFn: fetchCart })
}

/** Guests need a cart id before their first add; signed-in users are addressed by token. */
async function ensureGuestCart() {
  if (isSignedIn() || localStorage.getItem(CART_ID_KEY)) return
  const { cartId } = await unwrap(api.POST('/cart'))
  localStorage.setItem(CART_ID_KEY, cartId)
}

async function addItem(body: { productId: number; qty: number }): Promise<Cart> {
  await ensureGuestCart()
  try {
    return await unwrap(api.POST('/cart/items', { body }))
  } catch (e) {
    // A 404 for a stale guest cart id: drop it and retry once with a fresh cart.
    if (!isSignedIn() && e instanceof ApiError && e.status === 404) {
      localStorage.removeItem(CART_ID_KEY)
      await ensureGuestCart()
      return unwrap(api.POST('/cart/items', { body }))
    }
    throw e
  }
}

/** Every mutation stores the server's re-priced cart as-is: no optimistic totals. */
function useCartMutation<V>(fn: (vars: V) => Promise<Cart>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (cart) => queryClient.setQueryData(CART_KEY, cart),
    onError: (error) => {
      // The cart may have changed under us (or the guest cart is gone): reload it.
      if (error instanceof ApiError && error.status === 404) {
        void queryClient.invalidateQueries({ queryKey: CART_KEY })
      }
    },
  })
}

export const useAddCartItem = () => useCartMutation(addItem)

export const useUpdateLine = () =>
  useCartMutation(({ lineId, qty }: { lineId: number; qty: number }) =>
    unwrap(api.PATCH('/cart/items/{lineId}', { params: { path: { lineId } }, body: { qty } })),
  )

export const useRemoveLine = () =>
  useCartMutation((lineId: number) =>
    unwrap(api.DELETE('/cart/items/{lineId}', { params: { path: { lineId } } })),
  )

/** "Catan: quantity reduced to 3 (stock)" style text for a merge adjustment; null to stay silent. */
export function adjustmentMessage(a: CartAdjustment): string | null {
  switch (a.issue) {
    case 'QTY_REDUCED':
      return `${a.name}: quantity reduced to ${a.toQty} (stock)`
    case 'REMOVED_UNAVAILABLE':
      return `${a.name}: removed from your cart (no longer available)`
    default:
      return null // MERGED is expected: quantities simply added up
  }
}
