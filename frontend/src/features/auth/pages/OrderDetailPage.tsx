import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../../api/errors'
import { NotFoundPage } from '../../../app/NotFoundPage'
import { cardBrandLabel } from '../../../lib/card'
import { formatDate } from '../../../lib/date'
import { formatCents } from '../../../lib/money'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { Card, ErrorState, Skeleton } from '../../../ui'
import { useMyOrder, type Order } from '../api'
import { AddressBlock } from '../components/AddressBlock'
import { StatusBadge } from '../components/StatusBadge'

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'text-lg font-bold' : ''}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

interface OrderViewProps {
  order: Order
  backTo?: string
  /** Extra content under the date, such as the customer on the admin page. */
  children?: ReactNode
}

export function OrderView({ order, backTo = '/account?tab=orders', children }: OrderViewProps) {
  const taxPct = (order.taxRateBps / 100).toFixed(order.taxRateBps % 100 === 0 ? 0 : 2)
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-soft">
        <Link to={backTo} className="hover:underline">
          ← Back to orders
        </Link>
      </nav>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">Order {order.orderNumber}</h1>
        <StatusBadge status={order.status} />
      </header>
      <p className="text-ink-soft">
        Placed on <time dateTime={order.createdAt}>{formatDate(order.createdAt)}</time>
      </p>
      {children}

      <Card className="overflow-x-auto">
        <table className="w-full text-left">
          <caption className="sr-only">Items in order {order.orderNumber}</caption>
          <thead className="text-sm text-ink-soft">
            <tr>
              <th scope="col" className="pb-2 font-medium">
                Item
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                Qty
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                Price
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={`${item.productId}-${item.skuSnapshot}`} className="border-t border-line">
                <th scope="row" className="py-3 pr-2 font-semibold">
                  {item.nameSnapshot}
                  {item.discountCents > 0 && (
                    <span className="block text-sm font-normal text-success">
                      Bundle discount −{formatCents(item.discountCents)}
                    </span>
                  )}
                </th>
                <td className="py-3 text-right">{item.qty}</td>
                <td className="py-3 text-right">{formatCents(item.unitPriceCents)}</td>
                <td className="py-3 text-right font-semibold">
                  {formatCents(item.unitPriceCents * item.qty)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="mt-4 space-y-1 border-t border-line pt-4">
          <Row label="Subtotal" value={formatCents(order.subtotalCents)} />
          {order.discountCents > 0 && (
            <Row label="Discount" value={`−${formatCents(order.discountCents)}`} />
          )}
          <Row
            label={`Tax (${order.taxProvince} ${taxPct}%)`}
            value={formatCents(order.taxCents)}
          />
          <Row label="Total" value={formatCents(order.totalCents)} strong />
        </dl>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <h2 className="mb-2 font-semibold">Shipping address</h2>
          <AddressBlock address={order.shippingAddress} />
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Billing address</h2>
          <AddressBlock address={order.billingAddress} />
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Payment</h2>
          <p>
            {cardBrandLabel(order.cardBrand)} ending {order.cardLast4}
          </p>
          <p className="mt-2 text-sm text-ink-soft">
            Transaction <span className="break-all font-mono">{order.transactionId}</span>
          </p>
        </Card>
      </div>
    </div>
  )
}

export function OrderDetailPage() {
  const { id } = useParams()
  const orderId = /^\d+$/.test(id ?? '') ? Number(id) : NaN
  const order = useMyOrder(orderId)
  useDocumentTitle(order.data ? `Order ${order.data.orderNumber}` : 'Order')

  if (Number.isNaN(orderId)) return <NotFoundPage />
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
  return <OrderView order={order.data} />
}
