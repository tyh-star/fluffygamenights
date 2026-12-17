import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ApiError, messageForError } from '../../../api/errors'
import { formatCents } from '../../../lib/money'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { Button, buttonClasses, Card, EmptyState, ErrorState, Skeleton } from '../../../ui'
import { useCart, useRemoveLine, useUpdateLine, type Cart, type CartLine } from '../api'
import { CartLineRow } from '../components/CartLineRow'
import { CartTotals } from '../components/CartTotals'
import { lastCatalogUrl } from '../lastCatalog'

/** Units of one product across all of the cart's lines. */
const qtyOfProduct = (cart: Cart, productId: number) =>
  cart.lines.filter((l) => l.productId === productId).reduce((n, l) => n + l.qty, 0)

type Section = { bundleGroupId: string | null; lines: CartLine[] }

/** Consecutive grouping: lines sharing a bundleGroupId form one section, others stand alone. */
function sections(cart: Cart): Section[] {
  const out: Section[] = []
  for (const line of cart.lines) {
    const existing =
      line.bundleGroupId !== null && out.find((s) => s.bundleGroupId === line.bundleGroupId)
    if (existing) existing.lines.push(line)
    else out.push({ bundleGroupId: line.bundleGroupId, lines: [line] })
  }
  return out
}

function CartLoading() {
  return (
    <div role="status" aria-label="Loading cart" className="space-y-3">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}

function CartContents({ cart }: { cart: Cart }) {
  const navigate = useNavigate()
  const update = useUpdateLine()
  const remove = useRemoveLine()
  // Server-reported stock problems per line (cleared when that line next succeeds).
  const [lineErrors, setLineErrors] = useState<Record<number, string>>({})
  const clearError = (lineId: number) =>
    setLineErrors((prev) => {
      const { [lineId]: _gone, ...rest } = prev
      return rest
    })

  function changeQty(line: CartLine, qty: number) {
    if (qty === line.qty) return
    update.mutate(
      { lineId: line.lineId, qty },
      {
        onSuccess: () => clearError(line.lineId),
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'INSUFFICIENT_STOCK') {
            const available = error.details[0]?.available ?? line.stockAvailable
            setLineErrors((prev) => ({ ...prev, [line.lineId]: `Only ${available} left` }))
          } else toast.error(messageForError(error))
        },
      },
    )
  }

  function removeLine(line: CartLine) {
    remove.mutate(line.lineId, {
      onSuccess: () => clearError(line.lineId),
      onError: (error) => toast.error(messageForError(error)),
    })
  }

  // A line is "short" when the product's total in the cart exceeds its stock (stock fell
  // since the line was added, or the server just said so).
  const problemFor = (line: CartLine): string | undefined => {
    if (lineErrors[line.lineId]) return lineErrors[line.lineId]
    if (line.available && qtyOfProduct(cart, line.productId) > line.stockAvailable) {
      return `Only ${line.stockAvailable} left`
    }
    return undefined
  }
  const hasUnavailable = cart.lines.some((l) => !l.available)
  const hasStockProblem = cart.lines.some((l) => problemFor(l) !== undefined)
  const blocked = hasUnavailable || hasStockProblem

  const busyLine = (line: CartLine) =>
    (update.isPending && update.variables?.lineId === line.lineId) ||
    (remove.isPending && remove.variables === line.lineId)

  const discountFor = (groupId: string) =>
    cart.bundles.find((b) => b.bundleGroupId === groupId)?.discountCents

  const renderLine = (line: CartLine) => (
    <CartLineRow
      key={line.lineId}
      line={line}
      problem={problemFor(line)}
      busy={busyLine(line)}
      onQty={(qty) => changeQty(line, qty)}
      onRemove={() => removeLine(line)}
    />
  )

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <section aria-label="Cart items">
        <ul className="divide-y divide-line rounded-2xl border border-line bg-paper px-4 shadow-tile">
          {sections(cart).map((section) =>
            section.bundleGroupId === null ? (
              renderLine(section.lines[0])
            ) : (
              <li key={section.bundleGroupId} className="py-2">
                <div
                  role="group"
                  aria-label="Bundle"
                  className="rounded-xl border border-meeple bg-meeple-soft/40 px-3"
                >
                  <div className="flex items-center justify-between pt-3 text-sm font-semibold">
                    <span>Bundle</span>
                    {discountFor(section.bundleGroupId) ? (
                      <span className="text-success">
                        Bundle −{formatCents(discountFor(section.bundleGroupId) ?? 0)}
                      </span>
                    ) : null}
                  </div>
                  <ul className="divide-y divide-line">{section.lines.map(renderLine)}</ul>
                </div>
              </li>
            ),
          )}
        </ul>
      </section>

      <aside aria-label="Order summary">
        <Card className="space-y-4 lg:sticky lg:top-28">
          <h2 className="text-xl font-semibold">Summary</h2>
          <CartTotals cart={cart} />
          {hasUnavailable && (
            <p className="text-sm text-accent-dark">
              Remove unavailable items to continue to checkout.
            </p>
          )}
          <Button
            size="lg"
            className="w-full"
            disabled={blocked}
            onClick={() => navigate('/checkout')}
          >
            Checkout
          </Button>
          <Link to={lastCatalogUrl()} className={buttonClasses('secondary', 'md') + ' w-full'}>
            Continue shopping
          </Link>
        </Card>
      </aside>
    </div>
  )
}

export function CartPage() {
  useDocumentTitle('Your cart')
  const cart = useCart()

  let body
  if (cart.isError && !cart.data) {
    body = <ErrorState error={cart.error} onRetry={() => cart.refetch()} />
  } else if (!cart.data) {
    body = <CartLoading />
  } else if (cart.data.lines.length === 0) {
    body = (
      <EmptyState
        title="Your cart is empty"
        body="Find something fun for your next game night."
        action={
          <Link to={lastCatalogUrl()} className={buttonClasses('primary')}>
            Browse games
          </Link>
        }
      />
    )
  } else {
    body = <CartContents cart={cart.data} />
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Your cart</h1>
      {body}
    </div>
  )
}
