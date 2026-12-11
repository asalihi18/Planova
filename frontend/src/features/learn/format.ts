import type { Course, Level } from '../../api/types'
import { startOfDay } from '../../lib/dates'

export const LEVEL_LABEL: Record<Level, string> = { 0: 'offen', 1: 'gelesen', 2: 'verstanden', 3: 'wiederholt' }

/** Farben zur Auswahl (wie im Design, Tokens aus tokens.css) */
export const COURSE_COLORS = ['bx-700', 'ol-600', 'bx-300', 'ol-400', 'bx-900', 'ol-900', 'bx-600', 'ol-700'] as const

export const COLOR_NAME: Record<(typeof COURSE_COLORS)[number], string> = {
  'bx-700': 'Bordeaux',
  'ol-600': 'Oliv',
  'bx-300': 'Rosé',
  'ol-400': 'Salbei',
  'bx-900': 'Dunkles Bordeaux',
  'ol-900': 'Dunkles Oliv',
  'bx-600': 'Beere',
  'ol-700': 'Moos',
}

/** Aktuelles bzw. kommendes Semester: ab August → WS, Februar–Juli → SS. */
export function currentSemester(now = new Date()): string {
  const y = now.getFullYear() % 100
  const m = now.getMonth() + 1
  const pad = (n: number) => String((n + 100) % 100).padStart(2, '0')
  if (m >= 8) return `WS ${pad(y)}/${pad(y + 1)}`
  if (m === 1) return `WS ${pad(y - 1)}/${pad(y)}`
  return `SS ${pad(y)}`
}

/** "WS 26/27" → "Wintersemester 2026/27" */
export function semesterLong(s: string | null | undefined): string | null {
  if (!s) return null
  const ws = /^WS\s*(\d{2})\/(\d{2})$/i.exec(s.trim())
  if (ws) return `Wintersemester 20${ws[1]}/${ws[2]}`
  const ss = /^SS\s*(\d{2})$/i.exec(s.trim())
  if (ss) return `Sommersemester 20${ss[1]}`
  return s
}

/** Häufigstes Semester der aktiven Kurse */
export function mainSemester(courses: Course[]): string | null {
  const count = new Map<string, number>()
  for (const c of courses) if (c.semester) count.set(c.semester, (count.get(c.semester) ?? 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export function daysUntil(iso: string, now = new Date()): number {
  return Math.round((startOfDay(new Date(iso)).getTime() - startOfDay(now).getTime()) / 86_400_000)
}

export function examLabel(iso: string, now = new Date()): { text: string; soon: boolean; past: boolean } {
  const d = daysUntil(iso, now)
  const date = new Date(iso)
  if (d < 0) return { text: `Prüfung war am ${date.getDate()}.${date.getMonth() + 1}.`, soon: false, past: true }
  if (d === 0) return { text: 'Prüfung heute', soon: true, past: false }
  if (d === 1) return { text: 'Prüfung morgen', soon: true, past: false }
  if (d <= 14) return { text: `Prüfung in ${d} Tagen`, soon: true, past: false }
  return { text: `Prüfung ${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.`, soon: false, past: false }
}

export const fmtNumber = (n: number, digits = 1) =>
  n.toLocaleString('de-AT', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const fmtEcts = (n: number) => n.toLocaleString('de-AT', { maximumFractionDigits: 1 })

/** "1,7" oder "1.7" → 1.7; leer → null; ungültig → NaN */
export function parseDecimal(value: string): number | null {
  const v = value.trim().replace(',', '.')
  if (!v) return null
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : Number.NaN
}

/** ECTS aus abgeschlossenen Kursen und ECTS-gewichteter Notenschnitt */
export function studyStats(all: Course[]) {
  const done = all.filter((c) => c.status === 'completed')
  const ects = done.reduce((n, c) => n + (c.ects ?? 0), 0)
  const graded = done.filter((c) => c.grade !== null && (c.ects ?? 0) > 0)
  const weight = graded.reduce((n, c) => n + (c.ects ?? 0), 0)
  const average = weight ? graded.reduce((n, c) => n + c.grade! * (c.ects ?? 0), 0) / weight : null
  return { ects, average, completed: done.length }
}
