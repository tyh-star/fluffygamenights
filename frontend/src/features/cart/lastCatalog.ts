import { useEffect } from 'react'
import { useLocation } from 'react-router'

const KEY = 'fgn.lastCatalog'

/** Remembers the most recent catalog URL (with filters/page) for "Continue shopping" links. */
export function useRememberCatalogLocation() {
  const { pathname, search } = useLocation()
  useEffect(() => {
    if (pathname === '/catalog') sessionStorage.setItem(KEY, pathname + search)
  }, [pathname, search])
}

/** Where "Continue shopping" goes: the last catalog view, else the plain catalog. */
export function lastCatalogUrl(): string {
  const stored = sessionStorage.getItem(KEY)
  return stored?.startsWith('/catalog') ? stored : '/catalog'
}
