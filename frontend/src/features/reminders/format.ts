import type { Reminder } from '../../api/reminders'
import type { IconName } from '../../components/Icon'
import { dueLabel, fmtTime, isOverdue, isSameDay } from '../../lib/dates'
import { dayKey } from '../calendar/model'

export const KIND_ICON: Record<Reminder['kind'], IconName> = { event: 'cal', block: 'learn', task: 'tasks', habit: 'flame' }

export const reminderKey = (r: Reminder) => `${r.kind}:${r.id ?? 'alle'}:${r.at}`

export function reminderHref(r: Reminder): string {
  if (r.kind === 'task') return `/aufgaben?aufgabe=${r.id}`
  if (r.kind === 'habit') return '/routinen'
  return `/kalender?ansicht=tag&datum=${dayKey(new Date(r.at))}&eintrag=${r.id}`
}

/** „in 12 Min · 14:00 · HS 3“, „fällig morgen 18:00“, „heute noch offen“ */
export function reminderText(r: Reminder, now: number): string {
  const at = new Date(r.at)
  const today = new Date(now)
  if (r.kind === 'habit') return r.detail ?? 'Heute noch offen'
  if (r.kind === 'task') {
    return `${isOverdue(r.at, r.all_day, today) ? 'Überfällig seit' : 'Fällig'} ${dueLabel(r.at, r.all_day, today)}`
  }
  const minutes = Math.ceil((at.getTime() - now) / 60_000)
  const parts = r.all_day
    ? [dueLabel(r.at, true, today)]
    : minutes > 0 && minutes <= 60
      ? [`in ${minutes} Min`, fmtTime(at)]
      : [minutes <= 0 ? (minutes > -1 ? 'jetzt' : `seit ${fmtTime(at)}`) : dueLabel(r.at, false, today)]
  if (r.detail) parts.push(r.detail)
  return parts.join(' · ')
}

/** Wann erinnert wird: „13:45“ oder „morgen 9:00“ */
export function remindLabel(r: Reminder, now: number): string {
  const d = new Date(r.remind_at)
  return isSameDay(d, new Date(now)) ? fmtTime(d) : `morgen ${fmtTime(d)}`
}
