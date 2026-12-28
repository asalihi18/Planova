import type { Habit, Habits } from '../../api/habits'
import { addDays } from '../../lib/dates'
import { dayKey, parseDayKey } from '../calendar/model'

export const WEEKDAY_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']

/** „täglich · 20 Seiten“, „3× pro Woche · 18:00“ */
export function habitSub(h: Habit): string {
  return [
    h.frequency === 'daily' ? 'täglich' : `${h.target_per_week}× pro Woche`,
    h.description,
    h.remind_at?.slice(0, 5),
  ].filter(Boolean).join(' · ')
}

export function streakUnit(h: Habit, n = h.streak): string {
  if (h.frequency === 'daily') return n === 1 ? 'Tag' : 'Tage'
  return n === 1 ? 'Woche' : 'Wochen'
}

/** Die sieben Tage der Woche ab `monday` als Schlüssel „JJJJ-MM-TT“ */
export function weekKeys(monday: string): string[] {
  const start = parseDayKey(monday)!
  return Array.from({ length: 7 }, (_, i) => dayKey(addDays(start, i)))
}

/** Stufe 0–4 für die Übersicht: Anteil der erledigten Routinen an diesem Tag */
export function heatLevel(done: number, active: number): 0 | 1 | 2 | 3 | 4 {
  if (!done) return 0
  const share = done / Math.max(1, active)
  if (share >= 1) return 4
  if (share >= 0.6) return 3
  return share >= 0.3 ? 2 : 1
}

/** Hinweis unten auf der Seite: zuerst ein knappes Wochenziel, sonst die Regel zur Streak */
export function tip(data: Habits): { title: string; text: string } | null {
  const left = weekKeys(data.week_start).filter((d) => d >= data.today)
  const tight = data.habits
    .filter((h) => h.frequency === 'weekly')
    .map((h) => ({
      h,
      needed: h.week_expected - h.week_done.length,
      days: left.filter((d) => !h.week_done.includes(d)).length,
    }))
    .filter((x) => x.needed > 0 && x.needed <= x.days)
    .sort((a, b) => a.days - a.needed - (b.days - b.needed))[0]
  if (tight) {
    const { h, needed, days } = tight
    const when = days === 1 ? 'heute ist der letzte Tag' : `${days} Tage hast du noch Zeit`
    return { title: h.title, text: `fehlt diese Woche noch ${needed}×, ${when}.` }
  }
  if (data.habits.some((h) => h.frequency === 'weekly')) {
    return { title: 'Wochenziele', text: 'zählen in Wochen: Einzelne verpasste Tage brechen die Streak nicht.' }
  }
  return null
}
