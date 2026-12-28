import type { CSSProperties } from 'react'

import type { HeatDay } from '../../api/habits'
import { parseDayKey } from '../calendar/model'
import { heatLevel } from './format'

const dayFmt = new Intl.DateTimeFormat('de-AT', { weekday: 'short', day: 'numeric', month: 'long' })
const monthFmt = new Intl.DateTimeFormat('de-AT', { month: 'short' })

/** 26 Wochen als Raster: Spalte = Woche, Zeile = Wochentag. */
export function HeatMap({ days, rate }: { days: HeatDay[]; rate: number | null }) {
  const cells = days.map((d) => ({ ...d, date: parseDayKey(d.day)! }))
  const weeks = Math.ceil(days.length / 7)
  // Monatsname über der Woche, in der der Monat beginnt; ein angebrochener erster Monat nur, wenn Platz ist
  const months = cells
    .filter((c) => c.date.getDate() === 1)
    .map((c) => ({ label: monthFmt.format(c.date).replace('.', ''), col: Math.floor(cells.indexOf(c) / 7) + 1 }))
    .filter((m) => m.col <= weeks - 1)
  if (cells.length && (months[0]?.col ?? 99) > 3) {
    months.unshift({ label: monthFmt.format(cells[0].date).replace('.', ''), col: 1 })
  }
  const future = weeks * 7 - days.length

  return (
    <section className="card heat-card" aria-labelledby="heat-h">
      <div className="card-h">
        <h2 className="h-card" id="heat-h">Letzte 26 Wochen</h2>
        {rate !== null && <span className="meta" title="Tage mit mindestens einer erledigten Routine">{rate} % aller Tage</span>}
      </div>
      <div className="heat" style={{ '--weeks': weeks } as CSSProperties} role="img"
        aria-label={`Übersicht der letzten 26 Wochen${rate !== null ? `, an ${rate} Prozent der Tage mindestens eine Routine erledigt` : ''}`}>
        {cells.map((c, i) => (
          <i key={c.day} className={`l${heatLevel(c.done, c.active)}${i === cells.length - 1 ? ' t' : ''}`}
            title={`${dayFmt.format(c.date)}: ${c.active ? `${c.done} von ${c.active}` : 'noch keine Routine'}`} />
        ))}
        {Array.from({ length: future }, (_, i) => <i key={`f${i}`} className="f" />)}
      </div>
      <div className="heat-m" style={{ '--weeks': weeks } as CSSProperties} aria-hidden="true">
        {months.map((m) => <span key={m.col} style={{ gridColumnStart: m.col }}>{m.label}</span>)}
      </div>
      <div className="heat-l" aria-hidden="true">
        weniger{[0, 1, 2, 3, 4].map((l) => <i key={l} className={`l${l}`} />)}mehr
      </div>
    </section>
  )
}
