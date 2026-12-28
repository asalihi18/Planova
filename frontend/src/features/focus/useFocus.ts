import { createContext, use, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

import { type FocusSettings, NO_TARGET, remaining, roundsFor, type Target, type Timer } from './timer'

export interface FocusState {
  timer: Timer | null
  settings: FocusSettings
  /** Lernzeiten, die noch nicht beim Server sind */
  waiting: number
  start: (target: Target, rounds?: number) => void
  pause: () => void
  resume: () => void
  skip: () => void
  reset: () => void
  stop: () => void
  retarget: (target: Target) => void
  saveSettings: (s: FocusSettings) => void
}

export const FocusContext = createContext<FocusState | null>(null)

export function useFocus(): FocusState {
  const ctx = use(FocusContext)
  if (!ctx) throw new Error('useFocus außerhalb von <FocusProvider>')
  return ctx
}

/** Restzeit in ms; läuft der Timer, zweimal pro Sekunde neu */
export function useRemaining(timer: Timer | null): number {
  const [now, setNow] = useState(() => Date.now())
  const since = timer?.since ?? null
  useEffect(() => {
    if (since === null) return
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [since])
  // `now` kann älter sein als der Start
  return timer ? remaining(timer, Math.max(now, since ?? 0)) : 0
}

/** Startet den Timer und öffnet ihn. `minutes` = Länge des Lernblocks */
export function useStartFocus() {
  const { start, settings } = useFocus()
  const navigate = useNavigate()
  return (target: Partial<Target>, minutes?: number) => {
    start({ ...NO_TARGET, ...target }, minutes ? roundsFor(minutes, settings) : undefined)
    navigate('/fokus')
  }
}
