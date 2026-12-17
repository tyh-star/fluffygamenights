import type { UseQueryResult } from '@tanstack/react-query'
import { ApiError } from '../../../api/errors'
import { NotFoundPage } from '../../../app/NotFoundPage'
import { ErrorState, Skeleton } from '../../../ui'

/** What a detail page shows until its record has loaded. */
export function DetailState({ id, query }: { id: number; query: UseQueryResult }) {
  if (Number.isNaN(id)) return <NotFoundPage />
  if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundPage />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
  return (
    <div role="status" aria-label="Loading" className="mx-auto max-w-3xl space-y-3">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-56 w-full" />
    </div>
  )
}
