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

/** Leer = wie in den Einstellungen, -1 = ausdrücklich keine */
export const REMINDER_OPTIONS = [
  { value: '', label: 'Wie eingestellt' },
  { value: '-1', label: 'Keine' },
  { value: '0', label: 'Zum Termin' },
  { value: '15', label: '15 Minuten vorher' },
  { value: '60', label: '1 Stunde vorher' },
  { value: '1440', label: '1 Tag vorher' },
  { value: '10080', label: '1 Woche vorher' },
]

/** Vorgaben in den Einstellungen; leer = aus */
export const EVENT_REMINDERS = [
  { value: '', label: 'Aus' },
  { value: '0', label: 'Zum Beginn' },
  { value: '5', label: '5 Min vorher' },
  { value: '10', label: '10 Min vorher' },
  { value: '15', label: '15 Min vorher' },
  { value: '30', label: '30 Min vorher' },
  { value: '60', label: '1 Std vorher' },
]

export const DEADLINE_REMINDERS = [
  { value: '', label: 'Aus' },
  { value: '0', label: 'Am selben Tag' },
  { value: '1', label: '1 Tag vorher' },
  { value: '2', label: '2 Tage vorher' },
  { value: '3', label: '3 Tage vorher' },
  { value: '7', label: '1 Woche vorher' },
]

export const HABIT_REMINDERS = ['', '08:00', '12:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00'].map((value) => ({
  value, label: value || 'Aus',
}))

export function reminderLabel(minutes: number | null): string {
  if (minutes === null) return 'Wie eingestellt'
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
