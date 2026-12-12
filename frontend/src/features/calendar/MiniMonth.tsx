import { useState } from 'react'

import { Icon } from '../../components/Icon'
import { isSameDay } from '../../lib/dates'
import { MONTH, monthGrid, WEEKDAYS } from './model'

interface Props {
  selected: Date
  rangeStart: Date
  rangeEnd: Date
  now: Date
  onPick: (day: Date) => void
}

/** Kleiner Monatskalender zum Springen. */
export function MiniMonth({ selected, rangeStart, rangeEnd, now, onPick }: Props) {
  const [month, setMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1))
  const days = monthGrid(month)
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1))
  return (
    <section className="card pad mini" aria-label="Monat wählen">
      <div className="card-h">
        <h2 className="h-card">{MONTH.format(month)}{month.getFullYear() !== now.getFullYear() ? ` ${month.getFullYear()}` : ''}</h2>
        <div className="mini-nav">
          <button className="icon-btn sm" onClick={() => shift(-1)} aria-label="Vorheriger Monat"><Icon name="chev-l" /></button>
          <button className="icon-btn sm" onClick={() => shift(1)} aria-label="Nächster Monat"><Icon name="chev-r" /></button>
        </div>
      </div>
      <div className="mini-grid">
        {WEEKDAYS.map((d) => <span key={d} className="wd">{d}</span>)}
        {days.map((d) => {
          const inRange = d >= rangeStart && d < rangeEnd
          return (
            <button key={d.toISOString()}
              className={`${d.getMonth() !== month.getMonth() ? 'other' : ''}${inRange ? ' in' : ''}${isSameDay(d, now) ? ' today' : ''}`}
              aria-current={isSameDay(d, selected) ? 'date' : undefined}
              onClick={() => onPick(d)}>
              {d.getDate()}
            </button>
          )
        })}
      </div>
    </section>
  )
}
