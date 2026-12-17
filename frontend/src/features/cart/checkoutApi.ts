import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from '../../api/client'
import type { components } from '../../api/schema'
import { CART_KEY } from './api'

export type CheckoutRequest = components['schemas']['CheckoutRequest']
export type CheckoutOrder = components['schemas']['Order']

export interface CheckoutVars {
  body: CheckoutRequest
  idempotencyKey: string
}

export function useCheckout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: CheckoutVars) =>
      unwrap(
        api.POST('/checkout', { params: { header: { 'Idempotency-Key': idempotencyKey } }, body }),
      ),
    onSuccess: () => {
      // The order emptied the cart, added to history and decremented stock.
      void queryClient.invalidateQueries({ queryKey: CART_KEY })
      void queryClient.invalidateQueries({ queryKey: ['me', 'orders'] })
      void queryClient.invalidateQueries({ queryKey: ['products'] })
      void queryClient.invalidateQueries({ queryKey: ['product'] })
    },
  })
}
