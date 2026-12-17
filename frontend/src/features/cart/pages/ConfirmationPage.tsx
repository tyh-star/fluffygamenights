import { Link, useParams } from 'react-router'
import { ApiError } from '../../../api/errors'
import { NotFoundPage } from '../../../app/NotFoundPage'
import { cardBrandLabel } from '../../../lib/card'
import { formatCents } from '../../../lib/money'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { buttonClasses, Card, ErrorState, Skeleton } from '../../../ui'
import { useMyOrder, type Order } from '../../auth/api'
import { AddressBlock } from '../../auth/components/AddressBlock'
import { useAuth } from '../../auth/useAuth'
import { lastCatalogUrl } from '../lastCatalog'

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'text-lg font-bold' : ''}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function Confirmation({ order }: { order: Order }) {
  const { user } = useAuth()
  const taxPct = (order.taxRateBps / 100).toFixed(order.taxRateBps % 100 === 0 ? 0 : 2)
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold">
          Thanks{user ? `, ${user.firstName}` : ''}! Order {order.orderNumber} is placed
        </h1>
        <p className="text-ink-soft">We will email you when it ships.</p>
      </header>

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Items</h2>
        <ul className="divide-y divide-line">
          {order.items.map((item) => (
            <li
              key={`${item.productId}-${item.skuSnapshot}`}
              className="flex justify-between gap-4 py-2"
            >
              <span>
                {item.nameSnapshot} <span className="text-ink-soft">× {item.qty}</span>
              </span>
              <span className="font-semibold">{formatCents(item.unitPriceCents * item.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1 border-t border-line pt-4">
          <Row label="Subtotal" value={formatCents(order.subtotalCents)} />
          {order.discountCents > 0 && (
            <Row label="Discount" value={`−${formatCents(order.discountCents)}`} />
          )}
          <Row
            label={`Tax (${order.taxProvince} ${taxPct}%)`}
            value={formatCents(order.taxCents)}
          />
          <Row label="Shipping" value="Free" />
          <Row label="Total" value={formatCents(order.totalCents)} strong />
        </dl>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Shipping address</h2>
          <AddressBlock address={order.shippingAddress} />
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Payment</h2>
          <p>
            {cardBrandLabel(order.cardBrand)} •••• {order.cardLast4}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link to={`/account/orders/${order.id}`} className={buttonClasses('secondary')}>
          View order in your account
        </Link>
        <Link to={lastCatalogUrl()} className={buttonClasses('primary')}>
          Continue shopping
        </Link>
      </div>
    </div>
  )
}

export function ConfirmationPage() {
  const { orderId } = useParams()
  const id = /^\d+$/.test(orderId ?? '') ? Number(orderId) : NaN
  const order = useMyOrder(id)
  useDocumentTitle(order.data ? `Order ${order.data.orderNumber} placed` : 'Order placed')

  if (Number.isNaN(id)) return <NotFoundPage />
  if (order.isError) {
    return order.error instanceof ApiError && order.error.status === 404 ? (
      <NotFoundPage />
    ) : (
      <ErrorState error={order.error} onRetry={() => order.refetch()} />
    )
  }
  if (!order.data) {
    return (
      <div role="status" aria-label="Loading order" className="mx-auto max-w-3xl space-y-3">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-56 w-full" />
      </div>
    )
  }
  return <Confirmation order={order.data} />
}
