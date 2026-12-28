import type { Phase, Timer } from './timer'

export const PHASE_LABEL: Record<Phase, string> = { focus: 'Fokus', short: 'Pause', long: 'Lange Pause' }

/** 25 → „25 Min“, 90 → „1,5 h“ */
export function duration(minutes: number): string {
  return minutes < 60 ? `${minutes} Min` : `${hours(minutes)} h`
}

export const hours = (minutes: number) => (minutes / 60).toLocaleString('de-AT', { maximumFractionDigits: 1 })

/** „Fokus · 2/4“ */
export function phaseLine(t: Timer): string {
  return t.phase === 'focus' ? `Fokus · ${t.round}/${t.rounds}` : PHASE_LABEL[t.phase]
}
