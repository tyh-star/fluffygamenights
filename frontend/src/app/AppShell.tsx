import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Toaster } from 'sonner'
import { AuthProvider } from '../features/auth/AuthContext'
import { useAuth } from '../features/auth/useAuth'
import { cartQty, useCart } from '../features/cart/api'
import { useRememberCatalogLocation } from '../features/cart/lastCatalog'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { cx, Skeleton } from '../ui'

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-display text-2xl font-bold text-primary">
      {/* meeple */}
      <svg viewBox="0 0 24 24" className="size-7" aria-hidden>
        <path
          fill="#f6c945"
          stroke="#2b2a33"
          strokeWidth="1.5"
          strokeLinejoin="round"
          d="M12 2.5a3.5 3.5 0 0 0-2.2 6.2C8 9.6 6 10.4 4 11.2c-.6.3-.6 1.1 0 1.4l3.5 1.7-2.2 6.4c-.2.6.2 1.3.9 1.3h11.6c.7 0 1.1-.7.9-1.3l-2.2-6.4 3.5-1.7c.6-.3.6-1.1 0-1.4-2-.8-4-1.6-5.8-2.5A3.5 3.5 0 0 0 12 2.5Z"
        />
      </svg>
      fluffygamenights
    </Link>
  )
}

function SearchForm({ className }: { className?: string }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()
  const onCatalog = pathname === '/catalog'
  const urlQ = onCatalog ? (searchParams.get('q') ?? '') : ''

  const [value, setValue] = useState(urlQ)
  const debounced = useDebouncedValue(value, 300)
  // The last term this form pushed to the URL; lets us tell our own navigations
  // apart from external ones (e.g. "Clear filters") that should overwrite the input.
  const lastSent = useRef(urlQ)

  useEffect(() => {
    if (urlQ !== lastSent.current) {
      lastSent.current = urlQ
      setValue(urlQ)
    }
  }, [urlQ])

  function go(term: string, replace: boolean) {
    term = term.trim()
    if (term === urlQ) return
    lastSent.current = term
    const next = new URLSearchParams(onCatalog ? searchParams : undefined)
    if (term) next.set('q', term)
    else next.delete('q')
    next.delete('page')
    const search = next.toString()
    navigate({ pathname: '/catalog', search: search ? `?${search}` : '' }, { replace })
  }

  useEffect(() => {
    // Typing on a non-catalog page with an empty box shouldn't yank the user to /catalog.
    if (debounced.trim() === '' && !onCatalog) return
    go(debounced, true)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only react to the debounced value
  }, [debounced])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    go(value, false)
  }
  return (
    <form role="search" onSubmit={onSubmit} className={cx('flex gap-2', className)}>
      <label htmlFor="site-search" className="sr-only">
        Search games
      </label>
      <input
        id="site-search"
        name="q"
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search games…"
        className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-paper px-3"
      />
      <button
        type="submit"
        className="h-10 rounded-xl bg-primary px-4 font-semibold text-white hover:bg-primary-dark"
      >
        Search
      </button>
    </form>
  )
}

const navLink = ({ isActive }: { isActive: boolean }) =>
  cx('rounded-lg px-3 py-2 font-medium hover:bg-cream-dark', isActive && 'text-primary underline')

function AccountNav() {
  const { user, isAdmin, isLoading, logout } = useAuth()
  if (isLoading) return <Skeleton className="h-8 w-24" />
  if (!user) {
    return (
      <NavLink to="/login" className={navLink}>
        Sign in
      </NavLink>
    )
  }
  return (
    <>
      <span className="hidden px-2 font-semibold sm:inline">Hi, {user.firstName}</span>
      <NavLink to="/account" end className={navLink}>
        Account
      </NavLink>
      {isAdmin && (
        <NavLink to="/admin" className={navLink}>
          Admin
        </NavLink>
      )}
      <button
        type="button"
        onClick={logout}
        className="rounded-lg px-3 py-2 font-medium hover:bg-cream-dark"
      >
        Sign out
      </button>
    </>
  )
}

export function AppShell() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}

function CartLink() {
  const { data } = useCart()
  const count = cartQty(data)
  return (
    <Link
      to="/cart"
      aria-label={`Cart, ${count} items`}
      className="relative rounded-lg p-2 hover:bg-cream-dark"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h2l2.4 11h10.2L20 7H6.2" />
        <circle cx="9" cy="19.5" r="1.3" />
        <circle cx="17" cy="19.5" r="1.3" />
      </svg>
      <span
        aria-hidden
        className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-white"
      >
        {count}
      </span>
    </Link>
  )
}

function Shell() {
  useRememberCatalogLocation()
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only z-[60] rounded-lg bg-meeple px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Logo />
          {/* Desktop search sits inline; on mobile it wraps below (order-last, full width). */}
          <SearchForm className="order-last w-full md:order-none md:ml-4 md:w-auto md:max-w-md md:flex-1" />
          <nav aria-label="Main" className="ml-auto flex items-center gap-1">
            <NavLink to="/catalog" className={navLink}>
              Catalog
            </NavLink>
            <CartLink />
            <AccountNav />
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t border-line py-6 text-center text-sm text-ink-soft">
        Private course project — EECS 4413
      </footer>
      <Toaster richColors position="top-right" />
    </div>
  )
}
