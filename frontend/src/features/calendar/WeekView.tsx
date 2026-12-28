import type { CSSProperties, MouseEvent } from 'react'

import { Icon } from '../../components/Icon'
import { isSameDay } from '../../lib/dates'
import { type CalItem, daySegments, layoutColumns, onDay, pad, timeRange, WEEKDAYS } from './model'

const HOUR = 56 // Pixel pro Stunde

interface Props {
  days: Date[]
  items: CalItem[]
  now: Date
  onOpen: (item: CalItem) => void
  onCreate: (start: Date, allDay: boolean) => void
  onPickDay: (day: Date) => void
}

/** Wochen- bzw. Tagesansicht (eine Spalte pro Tag). */
export function WeekView({ days, items, now, onOpen, onCreate, onPickDay }: Props) {
  const perDay = days.map((d) => layoutColumns(daySegments(items, d)))
  const all = perDay.flat()
  const firstHour = Math.min(8, ...all.map((s) => Math.floor(s.startMin / 60)))
  const lastHour = Math.max(20, ...all.map((s) => Math.ceil(Math.max(s.endMin, s.startMin + 30) / 60)))
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i)
  const y = (min: number) => ((min - firstHour * 60) / 60) * HOUR
  const height = y(lastHour * 60)
  const nowMin = now.getHours() * 60 + now.getMinutes()

  const allDay = days.map((d) =>
    items
      .filter((i) => i.allDay && onDay(i, d))
      .sort((a, b) => Number(a.kind === 'deadline') - Number(b.kind === 'deadline') || a.start.getTime() - b.start.getTime()),
  )

  const createAt = (day: Date) => (e: MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const rect = e.currentTarget.getBoundingClientRect()
    const minutes = firstHour * 60 + Math.floor(((e.clientY - rect.top) / HOUR) * 2) * 30
    onCreate(new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60), false)
  }

  return (
    <div className="wk" style={{ '--days': days.length } as CSSProperties}>
      <div className="wk-row wk-head">
        <span />
        {days.map((d) => {
          const today = isSameDay(d, now)
          return (
            <button key={d.toISOString()} className={`wk-day${today ? ' today' : ''}`} onClick={() => onPickDay(d)}
              aria-label={d.toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })}>
              <span className="wd">{WEEKDAYS[(d.getDay() + 6) % 7]}</span>
              <span className="dn num">{d.getDate()}</span>
            </button>
          )
        })}
      </div>

      <div className="wk-row wk-allday">
        <span className="lab">ganz&shy;tägig</span>
        {days.map((d, i) => (
          <div key={d.toISOString()} className="wk-ad" onClick={(e) => e.target === e.currentTarget && onCreate(d, true)}>
            {allDay[i].map((item) => (
              <button key={item.key} className={`chip-ev ${item.kind}${item.done ? ' done' : ''}`}
                style={{ '--ic': item.color } as CSSProperties} onClick={() => onOpen(item)}
                title={`${item.title}${item.sub ? ` · ${item.sub}` : ''}`}>
                {item.kind === 'deadline' && <Icon name="flag" size={12} />}
                <span>{item.kind === 'deadline' && item.sub && /^\d/.test(item.sub) ? `${item.sub} ` : ''}{item.title}</span>
              </button>
            ))}
          </div>
        ))}
      </div>

      <div className="wk-body" style={{ height }}>
        <div className="wk-hours" aria-hidden="true">
          {hours.map((h) => (
            <div key={h} className="wk-line" style={{ top: y(h * 60) }}><span>{pad(h)}:00</span></div>
          ))}
        </div>
        {days.map((d, i) => {
          const today = isSameDay(d, now)
          return (
            <div key={d.toISOString()} className={`wk-col${today ? ' today' : ''}`} onClick={createAt(d)}
              style={{ gridColumn: i + 2 }}
              title="Klicken, um hier etwas einzutragen">
              {perDay[i].map(({ item, startMin, endMin, col, cols }) => {
                const top = y(startMin)
                const h = Math.max(22, y(Math.max(endMin, startMin + 30)) - top - 2)
                const past = (item.end ?? item.start) < now
                return (
                  <button
                    key={item.key}
                    className={`ev ${item.kind}${past ? ' past' : ''}${item.done ? ' done' : ''}${item.skipped ? ' skipped' : ''}${h < 40 ? ' short' : h < 66 ? ' mid' : ''}`}
                    style={{
                      top, height: h,
                      left: `calc(${(100 * col) / cols}% + 2px)`, width: `calc(${100 / cols}% - 4px)`,
                      '--ic': item.color,
                    } as CSSProperties}
                    onClick={() => onOpen(item)}
                  >
                    <b>{item.title}</b>
                    <span className="tm">{timeRange(item)}{item.sub ? ` · ${item.sub}` : ''}</span>
                  </button>
                )
              })}
              {today && nowMin >= firstHour * 60 && nowMin <= lastHour * 60 && (
                <div className="wk-now" style={{ top: y(nowMin) }} aria-hidden="true" />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
