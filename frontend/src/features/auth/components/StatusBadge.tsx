import { Badge, type BadgeVariant } from '../../../ui'
import type { Order } from '../api'

const STATUS: Record<Order['status'], { label: string; variant: BadgeVariant }> = {
  PLACED: { label: 'Placed', variant: 'highlight' },
  SHIPPED: { label: 'Shipped', variant: 'warning' },
  DELIVERED: { label: 'Delivered', variant: 'success' },
}

export function StatusBadge({ status }: { status: Order['status'] }) {
  const { label, variant } = STATUS[status]
  return <Badge variant={variant}>{label}</Badge>
}
