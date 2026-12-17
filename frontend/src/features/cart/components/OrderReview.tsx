import { formatCents } from '../../../lib/money'
import type { Cart } from '../api'
import { CartTotals } from './CartTotals'

/** Read-only list of the cart's lines plus its totals, for the checkout review. */
export function OrderReview({ cart }: { cart: Cart }) {
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line">
        {cart.lines.map((l) => (
          <li key={l.lineId} className="flex justify-between gap-4 py-2">
            <span>
              {l.name} <span className="text-ink-soft">× {l.qty}</span>
            </span>
            <span className="font-semibold">{formatCents(l.lineTotalCents)}</span>
          </li>
        ))}
      </ul>
      <CartTotals cart={cart} />
      <p className="text-sm text-ink-soft">Final tax is calculated for your shipping province.</p>
    </div>
  )
}
