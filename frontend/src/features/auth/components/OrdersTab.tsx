import { useState } from 'react'
import { Link } from 'react-router'
import { formatDate } from '../../../lib/date'
import { formatCents } from '../../../lib/money'
import { buttonClasses, EmptyState, ErrorState, Pagination, Skeleton } from '../../../ui'
import { useMyOrders } from '../api'
import { StatusBadge } from './StatusBadge'

const PAGE_SIZE = 10

export function OrdersTab() {
  const [page, setPage] = useState(0)
  const orders = useMyOrders(page, PAGE_SIZE)

  if (orders.isError) return <ErrorState error={orders.error} onRetry={() => orders.refetch()} />
  if (!orders.data) {
    return (
      <div role="status" aria-label="Loading orders" className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }
  const { items, totalPages } = orders.data
  if (items.length === 0 && page === 0) {
    return (
      <EmptyState
        title="No orders yet"
        body="When you place an order it will show up here."
        action={
          <Link to="/catalog" className={buttonClasses('primary')}>
            Browse games
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        {items.map((o) => (
          <li key={o.id}>
            <Link
              to={`/account/orders/${o.id}`}
              className="grid grid-cols-2 items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-paper p-4 shadow-tile hover:border-primary sm:grid-cols-[1.2fr_1fr_auto_auto_auto]"
            >
              <span className="font-semibold">{o.orderNumber}</span>
              <time dateTime={o.createdAt} className="text-ink-soft sm:text-ink">
                {formatDate(o.createdAt)}
              </time>
              <span>
                <StatusBadge status={o.status} />
              </span>
              <span className="text-ink-soft">
                {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'}
              </span>
              <span className="text-right font-semibold">{formatCents(o.totalCents)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
    </div>
  )
}
