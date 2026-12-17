import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { buttonClasses, EmptyState } from '../../../ui'
import { useAuth } from '../useAuth'
import { RequireAuth } from './RequireAuth'

/** Like RequireAuth, but signed-in non-admins see a 403-style page. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <AdminGate>{children}</AdminGate>
    </RequireAuth>
  )
}

function AdminGate({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth()
  if (isAdmin) return children
  return (
    <EmptyState
      title="Access denied"
      body="You don't have access to that page."
      action={
        <Link to="/" className={buttonClasses('primary')}>
          Back home
        </Link>
      }
    />
  )
}
