/** Hilfen für importierte Kalender, ohne Oberfläche */
import type { Source } from '../../api/sources'
import { dueLabel } from '../../lib/dates'

const MAX_BYTES = 5_000_000

/** Liest eine .ics-Datei; ältere Programme schreiben sie nicht in UTF-8. */
export async function readIcs(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error('Die Datei ist zu groß (höchstens 5 MB)')
  const bytes = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  if (!/^\s*BEGIN:VCALENDAR/i.test(text)) throw new Error('Das ist keine Kalender-Datei (.ics)')
  return text
}

export const countLabel = (n: number) => (n === 1 ? '1 kommender Termin' : `${n} kommende Termine`)

/** „Aktualisiert vor 2 Std · 84 kommende Termine“ */
export function statusLabel(s: Source, now: Date): string {
  if (!s.last_synced_at) return countLabel(s.upcoming)
  const minutes = Math.floor((now.getTime() - new Date(s.last_synced_at).getTime()) / 60_000)
  const ago = minutes < 1 ? 'gerade eben' : minutes < 60 ? `vor ${minutes} Min` : minutes < 1440 ? `vor ${Math.floor(minutes / 60)} Std`
    : `am ${dueLabel(s.last_synced_at, true, now)}`
  return `${s.kind === 'file' ? 'Datei geladen' : 'Aktualisiert'} ${ago} · ${countLabel(s.upcoming)}`
}
