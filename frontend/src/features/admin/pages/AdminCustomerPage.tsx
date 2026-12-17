import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { formatDate } from '../../../lib/date'
import { formatCents } from '../../../lib/money'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { DetailsTab } from '../../auth/components/DetailsTab'
import { StatusBadge } from '../../auth/components/StatusBadge'
import { useCustomer, useSales, useUpdateCustomer } from '../api'
import { DataTable } from '../components/DataTable'
import { DetailState } from '../components/DetailState'
import { toId } from '../toId'

function PurchaseHistory({ customerId }: { customerId: number }) {
  const [page, setPage] = useState(0)
  const filter = { customerId: String(customerId), productId: '', from: '', to: '' }
  return (
    <DataTable
      caption="Orders"
      query={useSales(filter, page)}
      empty="No orders yet"
      onPageChange={setPage}
      columns={[
        {
          label: 'Order',
          cell: (o) => (
            <Link to={`/admin/orders/${o.id}`} className="text-primary underline">
              {o.orderNumber}
            </Link>
          ),
        },
        { label: 'Date', cell: (o) => formatDate(o.createdAt) },
        { label: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
        { label: 'Items', right: true, cell: (o) => o.itemCount },
        { label: 'Total', right: true, cell: (o) => formatCents(o.totalCents) },
      ]}
    />
  )
}

export function AdminCustomerPage() {
  const id = toId(useParams().id)
  const customer = useCustomer(id)
  const update = useUpdateCustomer(id)
  useDocumentTitle('Customer')

  if (!customer.data) return <DetailState id={id} query={customer} />
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-soft">
        <Link to="/admin?tab=customers" className="hover:underline">
          ← Back to customers
        </Link>
      </nav>
      <h1 className="text-3xl font-bold">Customer</h1>
      <DetailsTab key={id} me={customer.data} save={update.mutateAsync} />
      <h2 className="text-xl font-semibold">Purchase history</h2>
      <PurchaseHistory customerId={id} />
    </div>
  )
}
