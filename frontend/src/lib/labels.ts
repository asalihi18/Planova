import type { Priority } from '../api/types'

export const PRIORITY_LABEL: Record<Priority, string> = { high: 'Hoch', mid: 'Mittel', low: 'Niedrig' }

export const RECURRENCE_OPTIONS = [
  { value: '', label: 'Nie' },
  { value: 'FREQ=DAILY', label: 'Täglich' },
  { value: 'FREQ=WEEKLY', label: 'Wöchentlich' },
  { value: 'FREQ=WEEKLY;INTERVAL=2', label: 'Alle 2 Wochen' },
  { value: 'FREQ=MONTHLY', label: 'Monatlich' },
]

export function recurrenceLabel(rule: string | null): string {
  if (!rule) return 'Nie'
  return RECURRENCE_OPTIONS.find((o) => o.value === rule)?.label ?? 'Benutzerdefiniert'
}

export const REMINDER_OPTIONS = [
  { value: '', label: 'Keine' },
  { value: '0', label: 'Zum Termin' },
  { value: '15', label: '15 Minuten vorher' },
  { value: '60', label: '1 Stunde vorher' },
  { value: '1440', label: '1 Tag vorher' },
]

export function reminderLabel(minutes: number | null): string {
  if (minutes === null) return 'Keine'
  return REMINDER_OPTIONS.find((o) => o.value === String(minutes))?.label ?? `${minutes} Minuten vorher`
}

export function effortLabel(effort: number | null, tracked: number): string | null {
  if (effort === null && !tracked) return null
  const parts = []
  if (effort !== null) parts.push(`${effort} Min`)
  if (tracked) parts.push(`${tracked} Min erfasst`)
  return parts.join(' · ')
}

/** Kursfarbe aus der Datenbank ("bx-700") → CSS-Farbe */
export function courseColor(color: string | null | undefined): string {
  if (!color) return 'var(--cat-task)'
  return /^(bx|ol)-\d{3}$/.test(color) ? `var(--c-${color}, var(--${color}))` : color
}
