import type { Task } from '../../api/types'
import { fmtTime, isSameDay } from '../../lib/dates'
import { courseColor } from '../../lib/labels'

const HOUR = 52 // Pixel pro Stunde
const MIN_BLOCK = 38

interface Props {
  tasks: Task[]
  now: Date
  onOpen: (task: Task) => void
}

/**
 * Zeitleiste des Tages. Zeigt vorerst Aufgaben mit Uhrzeit;
 * Termine und Lernblöcke kommen mit dem Kalender dazu.
 */
export function DayTimeline({ tasks, now, onOpen }: Props) {
  const timed = tasks
    .filter((t) => t.due_at && !t.due_all_day && isSameDay(new Date(t.due_at), now))
    .sort((a, b) => a.due_at!.localeCompare(b.due_at!))

  const minutes = (iso: string) => {
    const d = new Date(iso)
    return d.getHours() * 60 + d.getMinutes()
  }
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const first = Math.min(8, ...timed.map((t) => Math.floor(minutes(t.due_at!) / 60)), Math.floor(nowMin / 60))
  const last = Math.max(20, ...timed.map((t) => Math.ceil(minutes(t.due_at!) / 60) + 1), Math.ceil(nowMin / 60) + 1)
  const start = Math.max(0, first)
  const end = Math.min(24, last)
  const hours = Array.from({ length: end - start + 1 }, (_, i) => start + i)
  const y = (min: number) => ((min - start * 60) / 60) * HOUR

  // Blöcke untereinander schieben, wenn sie sich überlappen würden
  const blocks: { t: Task; top: number }[] = []
  for (const t of timed) {
    const prev = blocks.at(-1)
    const top = Math.max(y(minutes(t.due_at!)) - MIN_BLOCK / 2 + 8, prev ? prev.top + MIN_BLOCK + 4 : -Infinity)
    blocks.push({ t, top })
  }
  const prevBottom = blocks.length ? blocks[blocks.length - 1].top + MIN_BLOCK : 0
  const height = Math.max(y(end * 60), prevBottom + 8)

  return (
    <section className="card pad day" aria-labelledby="day-h">
      <div className="card-h">
        <h2 className="h-card" id="day-h">Dein Tag</h2>
        <span className="legend"><i className="dot" style={{ background: 'var(--cat-task)' }} />Aufgabe mit Uhrzeit</span>
      </div>
      <div className="tl" style={{ height }}>
        {hours.map((h) => (
          <div key={h} className="tl-h" style={{ top: y(h * 60) }}>
            {/* Stundenzahl ausblenden, wenn die Jetzt-Markierung darüber liegt */}
            {Math.abs(nowMin - h * 60) > 14 && <span>{String(h).padStart(2, '0')}:00</span>}
          </div>
        ))}
        <div className="tl-now" style={{ top: y(nowMin) }} aria-label={`Jetzt ${fmtTime(now)}`}>
          <span>{fmtTime(now)}</span>
        </div>
        {blocks.map(({ t, top }) => (
          <button
            key={t.id}
            className={`tl-b${t.done ? ' done' : ''}${!t.done && new Date(t.due_at!) < now ? ' late' : ''}`}
            style={{ top, '--bc': t.course ? courseColor(t.course.color) : 'var(--cat-task)' } as React.CSSProperties}
            onClick={() => onOpen(t)}
          >
            <span className="ttl">{t.title}{t.course ? <span className="meta"> · {t.course.short_name || t.course.name}</span> : null}</span>
            <span className="tm">{fmtTime(new Date(t.due_at!))}</span>
          </button>
        ))}
        {timed.length === 0 && (
          <p className="tl-empty meta">Keine Aufgaben mit Uhrzeit heute. Termine und Lernblöcke erscheinen hier, sobald der Kalender fertig ist.</p>
        )}
      </div>
    </section>
  )
}
