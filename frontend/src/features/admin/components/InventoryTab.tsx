import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { ApiError, messageForError } from '../../../api/errors'
import { formatDate } from '../../../lib/date'
import { formatCents } from '../../../lib/money'
import { useDebouncedValue } from '../../../lib/useDebouncedValue'
import { Badge, Button, Input } from '../../../ui'
import {
  useChangeStock,
  useInventory,
  useInventoryHistory,
  type InventoryEvent,
  type Product,
} from '../api'
import { DataTable } from './DataTable'
import { NewProductForm } from './NewProductForm'

const REASONS: Record<InventoryEvent['reason'], string> = {
  INITIAL: 'Opening stock',
  SALE: 'Sale',
  ADJUSTMENT: 'Adjustment',
}

/** "5" adds five units and "-2" removes two. */
function StockForm({ product }: { product: Product }) {
  const [value, setValue] = useState('')
  const changeStock = useChangeStock()
  const delta = /^[+-]?\d{1,7}$/.test(value.trim()) ? Number(value) : 0

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!delta) return
    try {
      const updated = await changeStock.mutateAsync({ id: product.id, delta })
      toast.success(`${product.name}: ${updated.stock} in stock`)
      setValue('')
    } catch (error) {
      const left = error instanceof ApiError ? error.details[0]?.available : undefined
      toast.error(left === undefined ? messageForError(error) : `Only ${left} in stock`)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex justify-end gap-2">
      <input
        aria-label={`Change stock of ${product.name}`}
        placeholder="+5 or -2"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-8 w-24 rounded-lg border border-line bg-paper px-2"
      />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        disabled={!delta}
        loading={changeStock.isPending}
      >
        Apply
      </Button>
    </form>
  )
}

function StockLevel({ product: p }: { product: Product }) {
  return (
    <span className="inline-flex items-center gap-2">
      {p.stock === 0 ? (
        <Badge variant="warning">Out of stock</Badge>
      ) : (
        p.stock <= p.lowStockThreshold && <Badge variant="warning">Low</Badge>
      )}
      {p.stock}
    </span>
  )
}

export function InventoryTab() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [adding, setAdding] = useState(false)
  const [history, setHistory] = useState<Product | null>(null)
  const [historyPage, setHistoryPage] = useState(0)
  const products = useInventory(useDebouncedValue(q.trim(), 300), page)
  const events = useInventoryHistory(history ? String(history.id) : '', historyPage)

  function showHistory(product: Product | null) {
    setHistory(product)
    setHistoryPage(0)
    document.getElementById('inventory-history')?.scrollIntoView?.({ behavior: 'smooth' })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Input
          label="Find a product"
          type="search"
          placeholder="Name, brand or SKU"
          className="w-full max-w-sm"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(0)
          }}
        />
        {!adding && <Button onClick={() => setAdding(true)}>Add a product</Button>}
      </div>
      {adding && <NewProductForm onDone={() => setAdding(false)} />}
      <DataTable
        caption="Products"
        query={products}
        empty="No products found"
        onPageChange={setPage}
        columns={[
          {
            label: 'Product',
            cell: (p) => (
              <>
                {p.name} {!p.active && <Badge>Inactive</Badge>}
                <span className="block text-sm font-normal text-ink-soft">
                  {p.sku} · {p.brand}
                </span>
              </>
            ),
          },
          { label: 'Price', right: true, cell: (p) => formatCents(p.priceCents) },
          { label: 'In stock', right: true, cell: (p) => <StockLevel product={p} /> },
          { label: 'Change stock', right: true, cell: (p) => <StockForm product={p} /> },
          {
            label: 'History',
            right: true,
            cell: (p) => (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Stock history of ${p.name}`}
                onClick={() => showHistory(p)}
              >
                View
              </Button>
            ),
          },
        ]}
      />
      <section aria-labelledby="inventory-history" className="space-y-3 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="inventory-history" className="scroll-mt-28 text-xl font-semibold">
            Inventory history{history && `: ${history.name}`}
          </h2>
          {history && (
            <Button size="sm" variant="secondary" onClick={() => showHistory(null)}>
              Show all products
            </Button>
          )}
        </div>
        <DataTable
          caption="Stock changes"
          query={events}
          empty="No stock changes yet"
          onPageChange={setHistoryPage}
          columns={[
            { label: 'Product', cell: (e) => e.name },
            { label: 'Date', cell: (e) => formatDate(e.createdAt) },
            {
              label: 'Change',
              right: true,
              cell: (e) => (e.delta > 0 ? `+${e.delta}` : String(e.delta)),
            },
            { label: 'Stock after', right: true, cell: (e) => e.stockAfter },
            {
              label: 'Reason',
              cell: (e) => REASONS[e.reason] + (e.orderNumber ? ` ${e.orderNumber}` : ''),
            },
            { label: 'By', cell: (e) => e.actorEmail ?? 'System' },
          ]}
        />
      </section>
    </div>
  )
}
