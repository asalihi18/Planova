/** Kalender-Logik ohne Oberfläche: Einträge vereinheitlichen, Tage, Überlappungen, Serienregeln. */
import type { CalendarData, CalEvent, Deadline, StudyBlock } from '../../api/calendar'
import type { Source } from '../../api/sources'
import type { Course } from '../../api/types'
import { addDays, fmtTime, isSameDay, startOfDay, startOfWeek } from '../../lib/dates'
import { courseColor } from '../../lib/labels'

export type Layer = 'lecture' | 'appointment' | 'block' | 'deadline'

export const LAYERS: { key: Layer; label: string; color: string }[] = [
  { key: 'lecture', label: 'Lehrveranstaltungen', color: 'var(--cat-event)' },
  { key: 'appointment', label: 'Termine', color: 'var(--bx-300)' },
  { key: 'block', label: 'Lernblöcke', color: 'var(--cat-study)' },
  { key: 'deadline', label: 'Fristen', color: 'var(--cat-task)' },
]

export const CATEGORY_LABEL = { lecture: 'Lehrveranstaltung', appointment: 'Termin', private: 'Privat' } as const

export interface CalItem {
  key: string
  kind: 'event' | 'block' | 'deadline'
  id: string
  title: string
  /** Zusatz, z. B. Ort oder Kurs */
  sub: string | null
  start: Date
  /** Ende (exklusiv); bei ganztägigen Terminen der Beginn des Folgetags nach dem letzten Tag */
  end: Date | null
  allDay: boolean
  color: string
  done: boolean
  skipped: boolean
  recurring: boolean
  layer: Layer
  source: CalEvent | StudyBlock | Deadline
}

export function toItems(data: CalendarData | undefined, courses: Course[], sources: Source[] = []): CalItem[] {
  if (!data) return []
  const byId = new Map(courses.map((c) => [c.id, c]))
  const name = (id: string | null) => {
    const c = id ? byId.get(id) : undefined
    return c ? c.short_name || c.name : null
  }
  const sourceColor = new Map(sources.map((s) => [s.id, s.color]))
  const items: CalItem[] = []

  for (const e of data.events) {
    const start = new Date(e.starts_at)
    let end = e.ends_at ? new Date(e.ends_at) : null
    if (e.all_day) end = addDays(startOfDay(end ?? start), 1)
    const course = e.course_id ? byId.get(e.course_id) : undefined
    const imported = e.source_id ? sourceColor.get(e.source_id) : undefined
    items.push({
      key: `e:${e.id}:${e.starts_at}`,
      kind: 'event',
      id: e.id,
      title: e.title,
      sub: [e.location, name(e.course_id)].filter(Boolean).join(' · ') || null,
      start,
      end,
      allDay: e.all_day,
      color: course ? courseColor(course.color) : imported ? courseColor(imported) : e.category === 'lecture' ? 'var(--cat-event)' : 'var(--bx-300)',
      done: false,
      skipped: false,
      recurring: !!e.recurrence_rule,
      layer: e.category === 'lecture' ? 'lecture' : 'appointment',
      source: e,
    })
  }
  for (const b of data.study_blocks) {
    items.push({
      key: `b:${b.id}`,
      kind: 'block',
      id: b.id,
      title: b.title,
      sub: name(b.course_id),
      start: new Date(b.starts_at),
      end: new Date(b.ends_at),
      allDay: false,
      color: 'var(--cat-study)',
      done: b.status === 'done',
      skipped: b.status === 'skipped',
      recurring: false,
      layer: 'block',
      source: b,
    })
  }
  for (const d of data.deadlines) {
    const due = new Date(d.due_at)
    items.push({
      key: `d:${d.id}`,
      kind: 'deadline',
      id: d.id,
      title: d.title,
      sub: d.due_all_day ? name(d.course_id) : fmtTime(due),
      start: due,
      end: null,
      allDay: true, // Fristen stehen in der Ganztags-Zeile
      color: 'var(--cat-task)',
      done: d.done,
      skipped: false,
      recurring: false,
      layer: 'deadline',
      source: d,
    })
  }
  return items
}

/** Liegt der Eintrag (auch teilweise) an diesem Tag? */
export function onDay(item: CalItem, day: Date): boolean {
  const from = startOfDay(day)
  const to = addDays(from, 1)
  if (!item.end || item.end <= item.start) return item.start >= from && item.start < to
  return item.start < to && item.end > from
}

export interface Segment {
  item: CalItem
  startMin: number
  endMin: number
}

/** Zeit-Einträge eines Tages in Minuten seit Mitternacht (Wanduhrzeit, auch an Umstellungstagen). */
export function daySegments(items: CalItem[], day: Date): Segment[] {
  const segs: Segment[] = []
  for (const item of items) {
    if (item.allDay || !onDay(item, day)) continue
    const startMin = isSameDay(item.start, day) ? item.start.getHours() * 60 + item.start.getMinutes() : 0
    let endMin = 1440
    if (!item.end) endMin = startMin
    else if (isSameDay(item.end, day)) endMin = item.end.getHours() * 60 + item.end.getMinutes()
    segs.push({ item, startMin, endMin })
  }
  return segs
}

/** Überlappende Einträge nebeneinander: Spalte und Spaltenzahl je Gruppe. */
export function layoutColumns<T extends { startMin: number; endMin: number }>(segs: T[], minHeightMin = 30): (T & { col: number; cols: number })[] {
  const sorted = [...segs].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)
  const out: (T & { col: number; cols: number })[] = []
  let group: (T & { col: number })[] = []
  let colEnds: number[] = []
  let groupEnd = -1
  const flush = () => {
    for (const s of group) out.push({ ...s, cols: colEnds.length })
    group = []
    colEnds = []
    groupEnd = -1
  }
  for (const s of sorted) {
    const visualEnd = Math.max(s.endMin, s.startMin + minHeightMin)
    if (group.length && s.startMin >= groupEnd) flush()
    let col = colEnds.findIndex((e) => e <= s.startMin)
    if (col === -1) {
      col = colEnds.length
      colEnds.push(visualEnd)
    } else colEnds[col] = visualEnd
    group.push({ ...s, col })
    groupEnd = Math.max(groupEnd, visualEnd)
  }
  flush()
  return out
}

// ---------- Datum ----------

export const pad = (n: number) => String(n).padStart(2, '0')
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const timeKey = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

export function parseDayKey(value: string | null): Date | null {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

/** "2026-12-04" + "10:30" → Date in lokaler Zeit */
export function combine(day: string, time: string): Date {
  const d = parseDayKey(day)!
  const [h, m] = time.split(':').map(Number)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h || 0, m || 0)
}

export function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const jan1 = Date.UTC(t.getUTCFullYear(), 0, 1)
  return Math.ceil(((t.getTime() - jan1) / 86_400_000 + 1) / 7)
}

/** 6 Wochen ab dem Montag vor dem Monatsersten */
export function monthGrid(month: Date): Date[] {
  const first = startOfWeek(new Date(month.getFullYear(), month.getMonth(), 1))
  return Array.from({ length: 42 }, (_, i) => addDays(first, i))
}

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
export const MONTH = new Intl.DateTimeFormat('de-AT', { month: 'long' })

export function timeRange(item: CalItem): string {
  if (item.allDay) return 'ganztägig'
  return item.end && item.end > item.start ? `${fmtTime(item.start)} – ${fmtTime(item.end)}` : fmtTime(item.start)
}

// ---------- Wiederholung ----------

export type Repeat = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'custom'

export const REPEAT_OPTIONS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'Keine' },
  { value: 'daily', label: 'Täglich' },
  { value: 'weekly', label: 'Wöchentlich' },
  { value: 'biweekly', label: 'Alle 2 Wochen' },
  { value: 'monthly', label: 'Monatlich' },
]

export function parseRule(rule: string | null): { repeat: Repeat; until: string } {
  if (!rule) return { repeat: 'none', until: '' }
  const parts = Object.fromEntries(rule.replace(/^RRULE:/, '').split(';').map((p) => p.split('=') as [string, string]))
  const { FREQ, INTERVAL, UNTIL, ...rest } = parts
  const until = UNTIL ? `${UNTIL.slice(0, 4)}-${UNTIL.slice(4, 6)}-${UNTIL.slice(6, 8)}` : ''
  if (Object.keys(rest).length) return { repeat: 'custom', until }
  if (FREQ === 'DAILY' && !INTERVAL) return { repeat: 'daily', until }
  if (FREQ === 'WEEKLY' && !INTERVAL) return { repeat: 'weekly', until }
  if (FREQ === 'WEEKLY' && INTERVAL === '2') return { repeat: 'biweekly', until }
  if (FREQ === 'MONTHLY' && !INTERVAL) return { repeat: 'monthly', until }
  return { repeat: 'custom', until }
}

export function buildRule(repeat: Repeat, until: string, original: string | null): string | null {
  if (repeat === 'none') return null
  if (repeat === 'custom') return original
  const base = { daily: 'FREQ=DAILY', weekly: 'FREQ=WEEKLY', biweekly: 'FREQ=WEEKLY;INTERVAL=2', monthly: 'FREQ=MONTHLY' }[repeat]
  return until ? `${base};UNTIL=${until.replaceAll('-', '')}T235959` : base
}

/** Für „+ Termin“: heute die nächste volle Stunde, sonst 10:00 am gewählten Tag. */
export function nextSlot(day: Date, now: Date): Date {
  const d = startOfDay(day)
  if (d.getTime() === startOfDay(now).getTime()) d.setHours(Math.min(22, now.getHours() + 1))
  else d.setHours(10)
  return d
}
