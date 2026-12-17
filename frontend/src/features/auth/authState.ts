import { createContext } from 'react'
import type { AuthResponse, Me, RegisterRequest } from './api'

export interface AuthContextValue {
  /** The signed-in user; undefined when signed out or while /me is loading. */
  user: Me | undefined
  isAuthenticated: boolean
  isAdmin: boolean
  /** A token exists but /me has not resolved yet. */
  isLoading: boolean
  /** Non-401 failure loading /me (e.g. network); the token is kept. */
  error: unknown
  login: (credentials: { email: string; password: string }) => Promise<AuthResponse>
  register: (body: Omit<RegisterRequest, 'guestCartId'>) => Promise<AuthResponse>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
