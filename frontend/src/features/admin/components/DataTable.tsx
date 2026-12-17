import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Card, cx, EmptyState, ErrorState, Pagination, Skeleton } from '../../../ui'
import type { Page } from '../api'

export interface Column<T> {
  label: string
  right?: boolean
  cell: (row: T) => ReactNode
}

interface DataTableProps<T> {
  caption: string
  query: UseQueryResult<Page<T>>
  columns: Column<T>[]
  empty: string
  onPageChange: (page: number) => void
}

/** A paged table with loading, error and empty states. The first column names the row. */
export function DataTable<T extends { id: number }>({
  caption,
  query,
  columns,
  empty,
  onPageChange,
}: DataTableProps<T>) {
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
  if (!query.data) {
    return (
      <div role="status" aria-label={`Loading ${caption.toLowerCase()}`} className="space-y-3">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    )
  }
  const { items, page, totalPages, totalItems } = query.data
  if (totalItems === 0) return <EmptyState title={empty} />
  return (
    <div className="space-y-4">
      <Card className="overflow-x-auto">
        <table className="w-full text-left">
          <caption className="pb-3 text-left text-sm text-ink-soft">
            {caption}: {totalItems}
          </caption>
          <thead className="text-sm text-ink-soft">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.label}
                  scope="col"
                  className={cx('whitespace-nowrap px-2 pb-2 font-medium', c.right && 'text-right')}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id} className="border-t border-line">
                {columns.map((c, i) =>
                  i === 0 ? (
                    <th key={c.label} scope="row" className="px-2 py-3 font-semibold">
                      {c.cell(row)}
                    </th>
                  ) : (
                    <td key={c.label} className={cx('px-2 py-3', c.right && 'text-right')}>
                      {c.cell(row)}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Pagination page={page} totalPages={totalPages} onPageChange={onPageChange} />
    </div>
  )
}
