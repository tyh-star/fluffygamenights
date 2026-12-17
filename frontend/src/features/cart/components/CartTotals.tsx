import { formatCents } from '../../../lib/money'
import type { Cart } from '../api'

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string
  value: string
  strong?: boolean
  tone?: 'success'
}) {
  return (
    <div
      className={`flex justify-between gap-4 ${strong ? 'text-lg font-bold' : ''} ${tone === 'success' ? 'text-success' : ''}`}
    >
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** Subtotal / discount / estimated tax / total, exactly as the server returned them. */
export function CartTotals({ cart }: { cart: Cart }) {
  return (
    <dl className="space-y-1">
      <Row label="Subtotal" value={formatCents(cart.subtotalCents)} />
      {cart.discountCents > 0 && (
        <Row label="Discount" value={`−${formatCents(cart.discountCents)}`} tone="success" />
      )}
      <Row
        label={cart.taxProvince ? `Est. tax (${cart.taxProvince})` : 'Est. tax'}
        value={formatCents(cart.taxEstimateCents)}
      />
      <Row label="Shipping" value="Free" />
      <div className="mt-2 border-t border-line pt-2">
        <Row label="Total" value={formatCents(cart.totalCents)} strong />
      </div>
    </dl>
  )
}
