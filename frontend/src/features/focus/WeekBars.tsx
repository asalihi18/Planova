import type { StudyTime } from '../../api/focus'
import { WEEKDAYS } from '../calendar/model'
import { duration, hours } from './format'

/** Lernzeit Mo bis So als Balken */
export function WeekBars({ data }: { data: StudyTime }) {
  const today = WEEKDAYS.findIndex((_, i) => {
    const d = new Date(`${data.week_start}T12:00`)
    d.setDate(d.getDate() + i)
    return d.getDate() === Number(data.today.slice(8))
  })
  const max = Math.max(60, ...data.days)
  return (
    <div className="wbars" role="img" aria-label={WEEKDAYS.map((d, i) => `${d}: ${duration(data.days[i])}`).join(', ')}>
      {data.days.map((min, i) => (
        <div key={WEEKDAYS[i]} className={`wb${i === today ? ' today' : ''}${min ? '' : ' no-n'}`}>
          <span className="n">{min ? hours(min) : ''}</span>
          <i style={{ height: `${min ? Math.max(8, (56 * min) / max) : 4}px` }} />
          <span className="d">{WEEKDAYS[i]}</span>
        </div>
      ))}
    </div>
  )
}

/** Karte „Lernzeit“ mit Wochenziel */
export function StudyTimeCard({ data }: { data: StudyTime }) {
  const pct = data.goal_minutes ? Math.min(100, (100 * data.week_minutes) / data.goal_minutes) : 0
  return (
    <section className="card pad study-time" aria-labelledby="time-h">
      <div className="card-h">
        <h2 className="h-card" id="time-h">Lernzeit</h2>
        <span className="meta"><b className="num">{hours(data.week_minutes)}</b> h diese Woche · Ziel {hours(data.goal_minutes)} h</span>
      </div>
      <div className="bar olive" role="progressbar" aria-label="Wochenziel" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <WeekBars data={data} />
    </section>
  )
}
