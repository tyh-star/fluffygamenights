import { useState } from 'react'
import { Link } from 'react-router'
import { maskedCard } from '../../../lib/card'
import { useDebouncedValue } from '../../../lib/useDebouncedValue'
import { Input } from '../../../ui'
import { useCustomers } from '../api'
import { DataTable } from './DataTable'

export function CustomersTab() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const customers = useCustomers(useDebouncedValue(q.trim(), 300), page)

  return (
    <div className="space-y-5">
      <Input
        label="Find a customer"
        type="search"
        placeholder="Name or email"
        className="max-w-sm"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setPage(0)
        }}
      />
      <DataTable
        caption="Customers"
        query={customers}
        empty="No customers found"
        onPageChange={setPage}
        columns={[
          {
            label: 'Name',
            cell: (c) => (
              <Link to={`/admin/customers/${c.id}`} className="text-primary underline">
                {c.firstName} {c.lastName}
              </Link>
            ),
          },
          { label: 'Email', cell: (c) => c.email },
          {
            label: 'Ships to',
            cell: (c) =>
              c.shippingAddress
                ? `${c.shippingAddress.city}, ${c.shippingAddress.province}`
                : 'Not set',
          },
          { label: 'Saved card', cell: (c) => (c.card ? maskedCard(c.card) : 'None') },
        ]}
      />
    </div>
  )
}
