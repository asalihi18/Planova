import type { LinkKind, LinkTarget } from '../../api/notes'
import type { IconName } from '../../components/Icon'
import { addDays, fmtTime, isSameDay, startOfDay } from '../../lib/dates'
import { dayKey } from '../calendar/model'

/** Kurz für die Liste: „10:42“, „Mo“, „28.11.“, „28.11.25“ */
export function noteDate(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (isSameDay(d, now)) return fmtTime(d)
  if (d > addDays(startOfDay(now), -6)) return d.toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '')
  const year = d.getFullYear() !== now.getFullYear() ? String(d.getFullYear()).slice(2) : ''
  return `${d.getDate()}.${d.getMonth() + 1}.${year}`
}

export function fullDate(iso: string): string {
  const d = new Date(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString('de-AT', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}

export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:[-'’.][\p{L}\p{N}]+)*/gu)?.length ?? 0
}

/** Wie im Backend: „#Kapitel 7“ → „kapitel-7“ */
export function cleanTag(raw: string): string {
  return raw.replace(/#/g, ' ').toLowerCase().trim().split(/\s+/).join('-')
}

export const cleanTitle = (raw: string) => raw.trim().split(/\s+/).join(' ')

/** Eingabe zu einer erlaubten Adresse; null = ungültig */
export function cleanUrl(raw: string): string | null {
  const value = raw.trim()
  if (/^(https?:\/\/|mailto:)\S+$/i.test(value)) return value
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(value)) return `mailto:${value}`
  if (/^[^\s:/]+\.[^\s:/]{2,}([/?#:]\S*)?$/.test(value)) return `https://${value}`
  return null
}

export const LINK_META: Record<LinkKind, { icon: IconName; label: string; color: string | null }> = {
  task: { icon: 'tasks', label: 'Aufgaben', color: 'var(--cat-task)' },
  event: { icon: 'cal', label: 'Termine', color: 'var(--cat-event)' },
  study_block: { icon: 'learn', label: 'Lernblöcke', color: 'var(--cat-study)' },
  note: { icon: 'notes', label: 'Notizen', color: null },
}

/** Zeitangabe zu einem verknüpften Eintrag */
export function linkWhen(t: LinkTarget): string | null {
  if (!t.at) return null
  if (t.recurring) return 'Serie'
  const d = new Date(t.at)
  if (t.kind === 'task') return `bis ${d.getDate()}.${d.getMonth() + 1}.`
  return `${isSameDay(d, new Date()) ? 'heute' : `${d.getDate()}.${d.getMonth() + 1}.`} ${fmtTime(d)}`
}

export function linkHref(t: LinkTarget): string {
  if (t.kind === 'task') return `/aufgaben?aufgabe=${t.target_id}`
  if (t.kind === 'note') return `/notizen/${t.target_id}`
  // Serien: heutige Woche; sonst der Tag, mit geöffnetem Eintrag
  return t.at && !t.recurring ? `/kalender?ansicht=tag&datum=${dayKey(new Date(t.at))}&eintrag=${t.target_id}` : '/kalender'
}
