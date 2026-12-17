import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { formatDate } from '../../../lib/date'
import { formatCents } from '../../../lib/money'
import { Button, Input, Select } from '../../../ui'
import { StatusBadge } from '../../auth/components/StatusBadge'
import { useAllCustomers, useAllProducts, useSales, type SalesFilter } from '../api'
import { DataTable } from './DataTable'

const NAMES = ['customerId', 'productId', 'from', 'to'] as const

/** Filters live in the URL, so Back from an order returns to the same list. */
export function SalesTab() {
  const [params, setParams] = useSearchParams()
  const [page, setPage] = useState(0)
  const customers = useAllCustomers()
  const products = useAllProducts()
  const filter = Object.fromEntries(
    NAMES.map((n) => [n, params.get(n) ?? '']),
  ) as unknown as SalesFilter
  const sales = useSales(filter, page)

  function update(changes: Partial<SalesFilter>) {
    const next = new URLSearchParams(params)
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value)
      else next.delete(name)
    }
    setPage(0)
    setParams(next, { replace: true })
  }

  return (
    <div className="space-y-5">
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.3fr_1.3fr_1fr_1fr_auto]">
        <Select
          label="Customer"
          value={filter.customerId}
          onChange={(e) => update({ customerId: e.target.value })}
        >
          <option value="">All customers</option>
          {customers.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.firstName} {c.lastName} ({c.email})
            </option>
          ))}
        </Select>
        <Select
          label="Product"
          value={filter.productId}
          onChange={(e) => update({ productId: e.target.value })}
        >
          <option value="">All products</option>
          {products.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Input
          label="From"
          type="date"
          value={filter.from}
          max={filter.to || undefined}
          onChange={(e) => update({ from: e.target.value })}
        />
        <Input
          label="To"
          type="date"
          value={filter.to}
          min={filter.from || undefined}
          onChange={(e) => update({ to: e.target.value })}
        />
        <Button
          variant="secondary"
          disabled={NAMES.every((n) => !filter[n])}
          onClick={() => update({ customerId: '', productId: '', from: '', to: '' })}
        >
          Clear
        </Button>
      </div>
      <DataTable
        caption="Orders"
        query={sales}
        empty="No orders found"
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
          {
            label: 'Customer',
            cell: (o) => (
              <>
                {o.customerName}
                <span className="block text-sm text-ink-soft">{o.customerEmail}</span>
              </>
            ),
          },
          { label: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
          { label: 'Items', right: true, cell: (o) => o.itemCount },
          { label: 'Total', right: true, cell: (o) => formatCents(o.totalCents) },
        ]}
      />
    </div>
  )
}
