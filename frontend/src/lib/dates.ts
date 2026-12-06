/** Datumsangaben auf Deutsch, in der Zeitzone des Browsers. */

const DAY = 86_400_000

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Montag der Woche (Woche = Mo bis So). */
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7
  return addDays(startOfDay(d), -day)
}

export function isSameDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime()
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY)
}

const time = new Intl.DateTimeFormat('de-AT', { hour: '2-digit', minute: '2-digit' })
const weekdayShort = new Intl.DateTimeFormat('de-AT', { weekday: 'short' })
const monthShort = new Intl.DateTimeFormat('de-AT', { month: 'short' })

export const fmtTime = (d: Date) => time.format(d)

/** "Mo, 7.12." bzw. "7.12.25" in einem anderen Jahr */
function shortDate(d: Date, now: Date): string {
  const wd = weekdayShort.format(d).replace('.', '')
  if (d.getFullYear() !== now.getFullYear()) return `${d.getDate()}.${d.getMonth() + 1}.${String(d.getFullYear()).slice(2)}`
  return `${wd}, ${d.getDate()}.${d.getMonth() + 1}.`
}

/** Kurzform für die Tabelle. */
export function dueLabel(dueAt: string, allDay: boolean, now = new Date()): string {
  const d = new Date(dueAt)
  const diff = daysBetween(now, d)
  if (diff === 0) return allDay ? 'heute' : fmtTime(d)
  if (diff === 1) return allDay ? 'morgen' : `morgen ${fmtTime(d)}`
  if (diff === -1) return 'gestern'
  return shortDate(d, now)
}

/** Langform für das Detail-Panel: "Heute, 4. Dez · 18:00" */
export function dueLong(dueAt: string, allDay: boolean, now = new Date()): string {
  const d = new Date(dueAt)
  const diff = daysBetween(now, d)
  const rel = diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : diff === -1 ? 'Gestern' : weekdayShort.format(d).replace('.', '')
  const month = monthShort.format(d).replace('.', '')
  const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''
  return `${rel}, ${d.getDate()}. ${month}${year}${allDay ? '' : ` · ${fmtTime(d)}`}`
}

export function isOverdue(dueAt: string | null, allDay: boolean, now = new Date()): boolean {
  if (!dueAt) return false
  const d = new Date(dueAt)
  return allDay ? startOfDay(d) < startOfDay(now) : d < now
}

/** Wert für <input type="datetime-local"> bzw. type="date" */
export function toLocalInput(iso: string | null, allDay: boolean): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return allDay ? date : `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Eingabe zurück in ISO mit Zeitzone. Ganztägig = 23:59 Ortszeit. */
export function fromLocalInput(value: string, allDay: boolean): string | null {
  if (!value) return null
  const d = allDay ? new Date(`${value.slice(0, 10)}T23:59`) : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
