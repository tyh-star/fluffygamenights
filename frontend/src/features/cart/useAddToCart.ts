import { toast } from 'sonner'
import { ApiError, messageForError } from '../../api/errors'
import { useAddCartItem } from './api'

interface AddToCartInput {
  productId: number
  qty: number
  /** Used only for the confirmation toast. */
  name: string
}

/** Add to the guest or signed-in cart (creating a guest cart first when needed), with toasts. */
export function useAddToCart() {
  const add = useAddCartItem()
  return {
    ...add,
    mutate: ({ productId, qty, name }: AddToCartInput) =>
      add.mutate(
        { productId, qty },
        {
          onSuccess: () => toast.success(`Added ${qty} × ${name} to cart`),
          onError: (error) => {
            const available = error instanceof ApiError ? error.details[0]?.available : undefined
            toast.error(
              error instanceof ApiError &&
                error.code === 'INSUFFICIENT_STOCK' &&
                available !== undefined
                ? `Only ${available} available in total (including what is already in your cart)`
                : messageForError(error),
            )
          },
        },
      ),
  }
}
