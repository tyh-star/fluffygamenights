import { Link } from 'react-router'
import { formatCents } from '../../../lib/money'
import { Button, cx } from '../../../ui'
import { ProductImage } from '../../catalog/components/ProductImage'
import { Stepper } from '../../catalog/components/Stepper'
import type { CartLine } from '../api'

interface Props {
  line: CartLine
  /** Text for an inline problem under the line, e.g. "Only 3 left". */
  problem?: string
  busy: boolean
  onQty: (qty: number) => void
  onRemove: () => void
}

export function CartLineRow({ line, problem, busy, onQty, onRemove }: Props) {
  const unavailable = !line.available
  return (
    <li
      className={cx(
        'grid grid-cols-[5rem_1fr] gap-x-4 gap-y-2 py-4 sm:grid-cols-[6rem_1fr_auto]',
        unavailable && 'opacity-60',
      )}
    >
      <div className="row-span-2 overflow-hidden rounded-xl border border-line sm:row-span-1">
        <ProductImage src={line.imageUrl} alt="" />
      </div>
      <div className="min-w-0">
        <Link
          to={`/products/${line.productId}`}
          className="font-semibold text-ink hover:text-primary hover:underline"
        >
          {line.name}
        </Link>
        <p className="text-sm text-ink-soft">{formatCents(line.unitPriceCents)} each</p>
        {unavailable && (
          <p className="mt-1 text-sm font-semibold text-accent-dark">
            No longer available — remove to continue
          </p>
        )}
        {problem && (
          <p role="alert" className="mt-1 text-sm font-semibold text-accent-dark">
            {problem}
          </p>
        )}
      </div>
      <div className="col-span-2 flex flex-wrap items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end">
        <p
          className="text-lg font-bold"
          aria-label={`Line total ${formatCents(line.lineTotalCents)}`}
        >
          {formatCents(line.lineTotalCents)}
        </p>
        <Stepper
          value={line.qty}
          onChange={onQty}
          max={line.stockAvailable}
          disabled={unavailable || busy}
          label={`Quantity for ${line.name}`}
        />
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={onRemove}
          aria-label={`Remove ${line.name}`}
        >
          Remove
        </Button>
      </div>
    </li>
  )
}
