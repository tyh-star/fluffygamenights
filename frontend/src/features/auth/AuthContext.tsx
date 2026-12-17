import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { CART_ID_KEY, TOKEN_KEY } from '../../api/client'
import { ApiError } from '../../api/errors'
import { adjustmentMessage, CART_KEY, emptyCartView } from '../cart/api'
import { fetchMe, ME_KEY, postLogin, postRegister, type AuthResponse } from './api'
import { AuthContext, type AuthContextValue } from './authState'

const readToken = () => localStorage.getItem(TOKEN_KEY)

/** Top-level cache keys that hold user-scoped data. */
const isUserScoped = (key: readonly unknown[]) => key[0] === ME_KEY[0]

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [token, setToken] = useState<string | null>(readToken)

  const meQuery = useQuery({
    queryKey: ME_KEY,
    queryFn: fetchMe,
    enabled: token !== null,
  })

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    // The guest-cart id may now point at the signed-out user's cart; don't carry it over.
    localStorage.removeItem(CART_ID_KEY)
    setToken(null)
    queryClient.removeQueries({ predicate: (q) => isUserScoped(q.queryKey) })
    queryClient.setQueryData(CART_KEY, emptyCartView())
  }, [queryClient])

  // Global rule: a 401 on any user-scoped query means the token is dead.
  useEffect(() => {
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return
      const error = event.action.error
      if (
        isUserScoped(event.query.queryKey) &&
        error instanceof ApiError &&
        error.code === 'UNAUTHENTICATED'
      ) {
        clearSession()
      }
    })
  }, [queryClient, clearSession])

  const startSession = useCallback(
    (res: AuthResponse) => {
      localStorage.setItem(TOKEN_KEY, res.token)
      // The guest cart was merged into the account's and closed; from now on the token addresses the cart.
      localStorage.removeItem(CART_ID_KEY)
      queryClient.setQueryData(ME_KEY, res.user)
      queryClient.setQueryData(CART_KEY, res.cart)
      setToken(res.token)
      for (const a of res.adjustments) {
        const message = adjustmentMessage(a)
        if (message) toast.info(message)
      }
    },
    [queryClient],
  )

  const login = useCallback<AuthContextValue['login']>(
    async (credentials) => {
      const res = await postLogin({
        ...credentials,
        guestCartId: localStorage.getItem(CART_ID_KEY),
      })
      startSession(res)
      return res
    },
    [startSession],
  )

  const register = useCallback<AuthContextValue['register']>(
    async (body) => {
      const res = await postRegister({ ...body, guestCartId: localStorage.getItem(CART_ID_KEY) })
      startSession(res)
      return res
    },
    [startSession],
  )

  // Navigating home happens in an effect, after the signed-out render: a guard on the
  // current page (e.g. /account) redirects to /login first, and going home must win.
  const goHomeAfterSignOut = useRef(false)
  useEffect(() => {
    if (token === null && goHomeAfterSignOut.current) {
      goHomeAfterSignOut.current = false
      navigate('/')
    }
  }, [token, navigate])

  const logout = useCallback(() => {
    goHomeAfterSignOut.current = true
    clearSession()
    toast.success('Signed out')
  }, [clearSession])

  const user = token ? meQuery.data : undefined
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== undefined,
      isAdmin: user?.role === 'ADMIN',
      isLoading: token !== null && meQuery.isPending,
      error: token !== null ? meQuery.error : null,
      login,
      register,
      logout,
    }),
    [user, token, meQuery.isPending, meQuery.error, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
