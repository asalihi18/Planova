import type { Session } from '@supabase/supabase-js'
import { createContext, use } from 'react'

export interface AuthState {
  session: Session | null
  /** true, bis feststeht, ob jemand angemeldet ist */
  loading: boolean
  /** Nutzer kam über einen „Passwort zurücksetzen“-Link */
  recovery: boolean
  /** nur auf diesem Gerät */
  signOut: () => Promise<void>
  signOutEverywhere: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = use(AuthContext)
  if (!ctx) throw new Error('useAuth außerhalb von <AuthProvider>')
  return ctx
}
