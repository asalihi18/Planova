import type { CSSProperties } from 'react'

import { fmtTime, isSameDay } from '../../lib/dates'
import { type CalItem, monthGrid, onDay, timeRange, WEEKDAYS } from './model'

interface Props {
  month: Date
  items: CalItem[]
  now: Date
  onOpen: (item: CalItem) => void
  onCreate: (start: Date, allDay: boolean) => void
  onPickDay: (day: Date) => void
}

const MAX = 3

export function MonthView({ month, items, now, onOpen, onCreate, onPickDay }: Props) {
  const days = monthGrid(month)
  return (
    <div className="mo">
      <div className="mo-head">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="mo-grid">
        {days.map((d) => {
          const list = items
            .filter((i) => onDay(i, d))
            .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime())
          const other = d.getMonth() !== month.getMonth()
          const today = isSameDay(d, now)
          return (
            <div key={d.toISOString()} className={`mo-cell${other ? ' other' : ''}${today ? ' today' : ''}`}
              onClick={(e) => e.target === e.currentTarget && onCreate(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10), false)}>
              <button className="mo-dn num" onClick={() => onPickDay(d)}
                aria-label={d.toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })}>
                {d.getDate()}
              </button>
              {list.slice(0, MAX).map((item) => (
                <button key={item.key} className={`mo-ev ${item.kind}${item.done ? ' done' : ''}`}
                  style={{ '--ic': item.color } as CSSProperties} onClick={() => onOpen(item)}
                  title={`${item.title} · ${timeRange(item)}`}>
                  <i className="dot" />
                  {!item.allDay && <span className="tm">{fmtTime(item.start)}</span>}
                  <span className="t">{item.title}</span>
                </button>
              ))}
              {list.length > MAX && (
                <button className="mo-more" onClick={() => onPickDay(d)}>+ {list.length - MAX} weitere</button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
