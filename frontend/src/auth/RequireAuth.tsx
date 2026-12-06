import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'

import { Star } from '../components/Icon'
import { useAuth } from './useAuth'

/** Nur für Angemeldete; sonst weiter zur Anmeldung (und danach zurück). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading, recovery } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="boot" aria-busy="true" aria-label="Planova wird geladen">
        <Star size={34} />
      </div>
    )
  }
  if (recovery) return <Navigate to="/passwort-neu" replace />
  if (!session) {
    const next = location.pathname + location.search
    return <Navigate to={`/anmelden${next !== '/' ? `?weiter=${encodeURIComponent(next)}` : ''}`} replace />
  }
  return children
}

/** Anmeldeseiten: Wer schon angemeldet ist, landet direkt in der App. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { session, loading, recovery } = useAuth()
  const location = useLocation()
  if (loading) return null
  if (recovery) return <Navigate to="/passwort-neu" replace />
  if (session) {
    const next = new URLSearchParams(location.search).get('weiter')
    return <Navigate to={next?.startsWith('/') && !next.startsWith('//') ? next : '/aufgaben'} replace />
  }
  return children
}
