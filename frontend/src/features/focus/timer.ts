/**
 * Rechenregeln des Fokus-Timers, ohne React und ohne Uhr: Jede Funktion bekommt die aktuelle Zeit übergeben.
 * Der Timer zählt keine Sekunden, sondern merkt sich, seit wann er läuft. Darum stimmt er auch nach dem
 * Neuladen, im Hintergrund und in mehreren Tabs.
 */
export type Phase = 'focus' | 'short' | 'long'

export interface FocusSettings {
  /** Minuten */
  focus: number
  short: number
  long: number
  /** Fokus-Phasen bis zur langen Pause */
  rounds: number
  /** Nach der Pause gleich weiterzählen */
  autoFocus: boolean
  sound: boolean
  notify: boolean
}

export const DEFAULT_SETTINGS: FocusSettings = {
  focus: 25, short: 5, long: 15, rounds: 4, autoFocus: false, sound: true, notify: false,
}

/** Wofür gelernt wird */
export interface Target {
  courseId: string | null
  topicId: string | null
  taskId: string | null
  blockId: string | null
  /** Name von Thema, Aufgabe oder Lernblock */
  title: string | null
}

export const NO_TARGET: Target = { courseId: null, topicId: null, taskId: null, blockId: null, title: null }

export interface Timer {
  target: Target
  phase: Phase
  /** ab 1 */
  round: number
  rounds: number
  /** Dauer der Phase in ms */
  length: number
  /** schon abgelaufen, ohne die laufende Strecke (ms) */
  elapsed: number
  /** Beginn der laufenden Strecke; null = angehalten */
  since: number | null
}

/** Eine ungestörte Lernstrecke, so wie das Backend sie speichert */
export interface Stretch {
  started_at: string
  ended_at: string
  planned_minutes: number
  completed: boolean
  course_id: string | null
  study_block_id: string | null
  task_id: string | null
}

export interface Step {
  timer: Timer | null
  /** abgeschlossene Strecke zum Speichern */
  stretch: Stretch | null
}

const MIN = 60_000
/** Kürzeres ist meist ein Versehen und wird nicht gespeichert */
const MIN_STRETCH = MIN
/** Endet eine Phase, während das Gerät schläft, läuft die nächste nicht unbemerkt weiter */
const LIVE = 90_000

export const phaseLength = (phase: Phase, s: FocusSettings) => s[phase] * MIN

export function remaining(t: Timer, now: number): number {
  const running = t.since === null ? 0 : Math.max(0, now - t.since)
  return Math.max(0, t.length - t.elapsed - running)
}

/** Zeitpunkt, an dem die laufende Phase endet */
export const endsAt = (t: Timer) => (t.since === null ? null : t.since + t.length - t.elapsed)

export function begin(target: Target, s: FocusSettings, now: number, rounds = s.rounds): Timer {
  return { target, phase: 'focus', round: 1, rounds, length: phaseLength('focus', s), elapsed: 0, since: now }
}

/** Hält an und gibt die gelernte Strecke zurück */
function halt(t: Timer, now: number): { timer: Timer; stretch: Stretch | null } {
  if (t.since === null) return { timer: t, stretch: null }
  const end = Math.min(Math.max(now, t.since), endsAt(t)!)
  const completed = end === endsAt(t)
  const timer = { ...t, elapsed: t.elapsed + end - t.since, since: null }
  if (t.phase !== 'focus' || (!completed && end - t.since < MIN_STRETCH)) return { timer, stretch: null }
  return {
    timer,
    stretch: {
      started_at: new Date(t.since).toISOString(),
      ended_at: new Date(end).toISOString(),
      planned_minutes: Math.round(t.length / MIN),
      completed,
      course_id: t.target.courseId,
      study_block_id: t.target.blockId,
      task_id: t.target.taskId,
    },
  }
}

function next(t: Timer, s: FocusSettings, since: number | null): Timer {
  const phase: Phase = t.phase !== 'focus' ? 'focus' : t.round >= t.rounds ? 'long' : 'short'
  const round = t.phase === 'short' ? t.round + 1 : t.phase === 'long' ? 1 : t.round
  return { ...t, phase, round, length: phaseLength(phase, s), elapsed: 0, since }
}

export const pause = (t: Timer, now: number): Step => halt(t, now)

export const resume = (t: Timer, now: number): Step => ({ timer: t.since === null ? { ...t, since: now } : t, stretch: null })

export const stop = (t: Timer, now: number): Step => ({ timer: null, stretch: halt(t, now).stretch })

/** Phase von vorn, angehalten */
export function reset(t: Timer, s: FocusSettings, now: number): Step {
  return { timer: { ...t, length: phaseLength(t.phase, s), elapsed: 0, since: null }, stretch: halt(t, now).stretch }
}

/** Zur nächsten Phase springen; sie läuft sofort */
export const skip = (t: Timer, s: FocusSettings, now: number): Step => ({ timer: next(t, s, now), stretch: halt(t, now).stretch })

/** Ist die Phase abgelaufen, geht es mit der nächsten weiter. Sonst null. */
export function advance(t: Timer, s: FocusSettings, now: number): Step | null {
  const end = endsAt(t)
  if (end === null || now < end) return null
  const goOn = now - end < LIVE && (t.phase === 'focus' || s.autoFocus)
  return { timer: next(t, s, goOn ? end : null), stretch: halt(t, now).stretch }
}

/** Anderes Ziel, ohne den Countdown zu verändern. Bisher Gelerntes zählt zum alten Ziel, außer es war nur kurz. */
export function retarget(t: Timer, target: Target, now: number): Step {
  if (t.since === null) return { timer: { ...t, target }, stretch: null }
  const { timer, stretch } = halt(t, now)
  return stretch ? { timer: { ...timer, target, since: now }, stretch } : { timer: { ...t, target }, stretch: null }
}

/** „Fokus starten“ irgendwo in der App: beginnt neu oder lenkt den schon laufenden Timer um. */
export function startFor(t: Timer | null, target: Target, s: FocusSettings, now: number, rounds?: number): Step {
  if (!t) return { timer: begin(target, s, now, rounds), stretch: null }
  if (t.phase !== 'focus') return { timer: { ...next(t, s, now), target }, stretch: null }
  const step = retarget(t, target, now)
  return { ...step, timer: resume(step.timer!, now).timer }
}

/** Neue Dauern gelten sofort, wenn die Phase noch nicht begonnen hat, sonst ab der nächsten. */
export function applySettings(t: Timer, s: FocusSettings, before: FocusSettings): Timer {
  const fresh = t.since === null && t.elapsed === 0
  // Ein Lernblock bringt seine eigene Rundenzahl mit; die bleibt, solange man sie nicht ändert
  const rounds = s.rounds === before.rounds ? t.rounds : Math.max(s.rounds, t.round)
  return { ...t, rounds, length: fresh ? phaseLength(t.phase, s) : t.length }
}

/** Wie viele Fokus-Phasen in einen Lernblock passen */
export function roundsFor(minutes: number, s: FocusSettings): number {
  return Math.min(8, Math.max(1, Math.round((minutes + s.short) / (s.focus + s.short))))
}

/** 1002000 → „16:42“ */
export function clock(ms: number): string {
  const sec = Math.ceil(ms / 1000)
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
}
