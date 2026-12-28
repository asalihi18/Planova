import type { CSSProperties } from 'react'

import { fmtTime } from '../../lib/dates'
import { layoutColumns } from '../calendar/model'

const HOUR = 52 // Pixel pro Stunde

export interface TimelineEntry {
  key: string
  title: string
  sub: string | null
  start: Date
  /** null = Zeitpunkt (z. B. Frist einer Aufgabe) */
  end: Date | null
  color: string
  done: boolean
  onOpen: () => void
}

interface Props {
  entries: TimelineEntry[]
  allDay: TimelineEntry[]
  now: Date
}

const LEGEND = [
  { label: 'Termin', color: 'var(--cat-event)' },
  { label: 'Lernen', color: 'var(--cat-study)' },
  { label: 'Aufgabe', color: 'var(--cat-task)' },
  { label: 'Routine', color: 'var(--cat-habit)' },
]

/** Zeitleiste des Tages: Termine, Lernblöcke, Aufgaben und Routinen mit Uhrzeit. */
export function DayTimeline({ entries, allDay, now }: Props) {
  const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes()
  const segs = layoutColumns(
    entries.map((e) => ({
      entry: e,
      startMin: minutes(e.start),
      endMin: e.end ? (e.end.getDate() !== e.start.getDate() ? 1440 : minutes(e.end)) : minutes(e.start),
    })),
    40,
  )
  const nowMin = minutes(now)
  const start = Math.max(0, Math.min(8, ...segs.map((s) => Math.floor(s.startMin / 60)), Math.floor(nowMin / 60)))
  const end = Math.min(24, Math.max(20, ...segs.map((s) => Math.ceil(Math.max(s.endMin, s.startMin + 40) / 60)), Math.ceil(nowMin / 60) + 1))
  const hours = Array.from({ length: end - start + 1 }, (_, i) => start + i)
  const y = (min: number) => ((min - start * 60) / 60) * HOUR

  return (
    <section className="card pad day" aria-labelledby="day-h">
      <div className="card-h">
        <h2 className="h-card" id="day-h">Dein Tag</h2>
        <span className="legend">
          {LEGEND.map((l) => <span key={l.label}><i className="dot" style={{ background: l.color }} />{l.label}</span>)}
        </span>
      </div>
      {allDay.length > 0 && (
        <div className="tl-allday">
          {allDay.map((e) => (
            <button key={e.key} className="chip-ev" style={{ '--ic': e.color } as CSSProperties} onClick={e.onOpen}>
              <span>{e.title}</span>
            </button>
          ))}
        </div>
      )}
      <div className="tl" style={{ height: y(end * 60) }}>
        {hours.map((h) => (
          <div key={h} className="tl-h" style={{ top: y(h * 60) }}>
            {/* Stundenzahl ausblenden, wenn die Jetzt-Markierung darüber liegt */}
            {Math.abs(nowMin - h * 60) > 14 && <span>{String(h).padStart(2, '0')}:00</span>}
          </div>
        ))}
        <div className="tl-now" style={{ top: y(nowMin) }} aria-label={`Jetzt ${fmtTime(now)}`}>
          <span>{fmtTime(now)}</span>
        </div>
        {segs.map(({ entry: e, startMin, endMin, col, cols }) => {
          const top = y(startMin)
          const height = Math.max(36, y(Math.max(endMin, startMin + 40)) - top - 3)
          const past = (e.end ?? e.start) < now
          return (
            <button
              key={e.key}
              className={`tl-b${e.done ? ' done' : ''}${past && !e.done ? ' past' : ''}${height < 50 ? ' short' : ''}`}
              style={{
                top, height,
                left: `calc(10px + (100% - 10px) * ${col / cols})`, width: `calc((100% - 10px) / ${cols} - 4px)`,
                '--bc': e.color,
              } as CSSProperties}
              onClick={e.onOpen}
            >
              <span className="ttl">{e.title}{e.sub && <span className="meta">{e.sub}</span>}</span>
              <span className="tm">{e.end ? `${fmtTime(e.start)} – ${fmtTime(e.end)}` : fmtTime(e.start)}</span>
            </button>
          )
        })}
        {entries.length === 0 && (
          <p className="tl-empty meta">Heute ist nichts eingeplant. Termine und Lernblöcke trägst du im Kalender ein.</p>
        )}
      </div>
    </section>
  )
}
