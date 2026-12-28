import type { HitKind, SearchArea, SearchHit } from '../../api/search'
import type { IconName } from '../../components/Icon'
import { dueLabel, fmtTime, isSameDay } from '../../lib/dates'
import { dayKey } from '../calendar/model'
import { noteDate } from '../notes/format'

export const AREA_LABEL: Record<SearchArea, string> = {
  tasks: 'Aufgaben', calendar: 'Termine', notes: 'Notizen', courses: 'Kurse', habits: 'Routinen',
}

export const KIND: Record<HitKind, { icon: IconName; label: string; color: string | null }> = {
  task: { icon: 'tasks', label: 'Aufgabe', color: 'var(--cat-task)' },
  event: { icon: 'cal', label: 'Termin', color: 'var(--cat-event)' },
  study_block: { icon: 'learn', label: 'Lernblock', color: 'var(--cat-study)' },
  note: { icon: 'notes', label: 'Notiz', color: null },
  course: { icon: 'learn', label: 'Kurs', color: null },
  topic: { icon: 'learn', label: 'Thema', color: null },
  habit: { icon: 'flame', label: 'Routine', color: null },
}

const STATE_LABEL: Partial<Record<SearchHit['state'], string>> = { skipped: 'ausgelassen', archived: 'archiviert' }

export function stateLabel(hit: SearchHit): string | null {
  if (hit.state === 'done') return hit.kind === 'course' ? 'abgeschlossen' : 'erledigt'
  return STATE_LABEL[hit.state] ?? null
}

/** Wörter wie im Backend: „#Raft  Wahl“ → ["Raft", "Wahl"] */
export function searchWords(q: string): string[] {
  return q.split(/\s+/).filter(Boolean).map((w) => w.replace(/^#+/, '') || w)
}

export function hitWhen(hit: SearchHit, now = new Date()): string | null {
  if (!hit.at) return null
  if (hit.kind === 'note') return noteDate(hit.at, now)
  const d = new Date(hit.at)
  if (hit.kind === 'task') return dueLabel(hit.at, hit.all_day, now)
  if (hit.kind === 'course') return hit.state === 'open' && d >= now ? `Prüfung ${d.getDate()}.${d.getMonth() + 1}.` : null
  if (isSameDay(d, now)) return hit.all_day ? 'heute' : `heute ${fmtTime(d)}`
  const day = dueLabel(hit.at, true, now)
  return hit.all_day ? day : `${day} ${fmtTime(d)}`
}

export function hitHref(hit: SearchHit): string {
  switch (hit.kind) {
    case 'task': return `/aufgaben?aufgabe=${hit.id}`
    case 'note': return `/notizen/${hit.id}`
    case 'course': return `/lernen/${hit.id}`
    case 'topic': return hit.course ? `/lernen/${hit.course.id}` : '/lernen'
    case 'habit': return '/routinen'
    default: return `/kalender?ansicht=tag&datum=${dayKey(new Date(hit.at!))}&eintrag=${hit.id}`
  }
}

/** Text in Stücke teilen; ungerade Stellen sind Treffer. */
export function splitMatches(text: string, words: string[]): string[] {
  if (!words.length) return [text]
  // Längere Wörter zuerst, sonst gewinnt „a“ vor „ab“
  const parts = [...words].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return text.split(new RegExp(`(${parts.join('|')})`, 'giu'))
}
