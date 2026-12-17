import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Skeleton, ErrorState } from '../../../ui'
import { useAuth } from '../useAuth'

/** Redirects signed-out visitors to /login?next=<current path>. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading, error } = useAuth()
  const location = useLocation()

  if (isAuthenticated) return children
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading your account" className="space-y-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (error) return <ErrorState error={error} />

  const next = encodeURIComponent(location.pathname + location.search)
  return <Navigate to={`/login?next=${next}`} replace />
}
