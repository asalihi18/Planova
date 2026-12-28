import { Icon } from '../../components/Icon'
import { WEEKDAYS } from '../calendar/model'
import { WEEKDAY_LONG, weekKeys } from './format'

/** Die Woche als sieben Kreise: Haken = mindestens eine Routine erledigt. */
export function WeekDots({ weekStart, today, done }: { weekStart: string; today: string; done: string[] }) {
  const days = weekKeys(weekStart)
  const label = days
    .filter((d) => d <= today)
    .map((d) => `${WEEKDAY_LONG[days.indexOf(d)]}: ${done.includes(d) ? 'erledigt' : 'offen'}`)
    .join(', ')
  return (
    <div className="hwk" role="img" aria-label={label}>
      {days.map((d, i) => {
        const on = done.includes(d)
        return (
          <div key={d} className={d === today ? 'today' : undefined}>
            <i className={on ? 'on' : undefined}>{on && <Icon name="check" />}</i>
            <span>{WEEKDAYS[i]}</span>
          </div>
        )
      })}
    </div>
  )
}
