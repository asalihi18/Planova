import { Link } from 'react-router'

import { useCheckHabit, useHabits } from '../../api/habits'
import { Icon } from '../../components/Icon'
import { habitSub } from './format'
import { WeekDots } from './WeekDots'

/** Karte „Routinen“ auf der Heute-Seite: Streak, Woche und die Routinen von heute zum Abhaken. */
export function HabitsCard({ onError }: { onError: (message: string) => void }) {
  const { data, isError } = useHabits()
  const check = useCheckHabit()
  if (isError) return null      // der Hinweis „Backend nicht erreichbar“ steht schon oben auf der Seite
  const today = (data?.habits ?? [])
    .filter((h) => h.due_today || h.done_today)
    .sort((a, b) => (a.remind_at ?? '99').localeCompare(b.remind_at ?? '99'))

  return (
    <section className="card pad habits-card" aria-labelledby="habits-h" aria-busy={!data}>
      <div className="card-h">
        <h2 className="h-card" id="habits-h"><Link to="/routinen">Routinen</Link></h2>
        {!!data?.habits.length && (
          <span className="streak" title="Tage in Folge mit mindestens einer erledigten Routine">
            <Icon name="flame" /><span className="num">{data.summary.streak}</span>
            <span className="meta">{data.summary.streak === 1 ? 'Tag' : 'Tage'} Streak</span>
          </span>
        )}
      </div>
      {data && data.habits.length === 0 && (
        <p className="meta none">Noch keine Routine. <Link to="/routinen">Erste anlegen</Link></p>
      )}
      {!!data?.habits.length && (
        <>
          <WeekDots weekStart={data.week_start} today={data.today} done={data.summary.days_done} />
          {today.length === 0 && <p className="meta none">Heute steht keine Routine an.</p>}
          <ul className="habit-rows">
            {today.map((h) => (
              <li key={h.id} className={h.done_today ? 'done' : undefined}>
                <button
                  className={`hk today${h.done_today ? ' on' : ''}`}
                  role="checkbox"
                  aria-checked={h.done_today}
                  aria-label={h.done_today ? `Haken bei „${h.title}“ entfernen` : `„${h.title}“ abhaken`}
                  onClick={() => check.mutate({ id: h.id, day: data.today, done: !h.done_today }, { onError: (e) => onError(e.message) })}
                >
                  {h.done_today && <Icon name="check" />}
                </button>
                <div className="t"><b>{h.title}</b><span className="meta">{habitSub(h)}</span></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
