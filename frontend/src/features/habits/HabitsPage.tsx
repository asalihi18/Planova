import { useEffect, useState } from 'react'

import { type Habit, type Habits, useCheckHabit, useHabits, useSaveHabit } from '../../api/habits'
import { useCourses } from '../../api/courses'
import { Icon } from '../../components/Icon'
import { courseColor } from '../../lib/labels'
import { isoWeek, parseDayKey, WEEKDAYS } from '../calendar/model'
import { habitSub, streakUnit, tip, WEEKDAY_LONG, weekKeys } from './format'
import { HabitDialog } from './HabitDialog'
import { HeatMap } from './HeatMap'
import { WeekDots } from './WeekDots'

export function HabitsPage() {
  const query = useHabits()
  const data = query.data
  /** undefined = zu, null = neue Routine */
  const [editing, setEditing] = useState<Habit | null | undefined>(undefined)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  // „N“ legt eine Routine an
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return
      if (el.closest('input, textarea, select, [contenteditable], dialog')) return
      e.preventDefault()
      setEditing(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const hint = data ? tip(data) : null

  return (
    <>
      <main className="main">
        <div className="top">
          <div>
            <div className="eyebrow">
              {data
                ? `KW ${isoWeek(parseDayKey(data.today)!)}${data.due_today ? ` · ${data.done_today} von ${data.due_today} heute` : ''}`
                : ' '}
            </div>
            <h1>Routinen</h1>
          </div>
          <div className="r">
            <button className="btn btn-primary" onClick={() => setEditing(null)} title="Neue Routine (N)">
              <Icon name="plus" />Routine
            </button>
          </div>
        </div>

        {query.isError && (
          <div className="banner-note" role="alert">
            <Icon name="wifi-off" />
            <span><b>Routinen konnten nicht geladen werden.</b> {query.error.message}. Läuft das Backend?</span>
            <button className="btn btn-ghost" onClick={() => query.refetch()}>Erneut versuchen</button>
          </div>
        )}

        {query.isPending && <div className="card pad hab-skel">{[0, 1, 2].map((i) => <span key={i} className="skeleton" />)}</div>}

        {data && data.habits.length === 0 && (
          <section className="card empty">
            <div className="ill"><Icon name="flame" /></div>
            <h3>Klein anfangen, dranbleiben</h3>
            <p>Eine Routine ist etwas, das du täglich oder ein paar Mal pro Woche tun willst: 20 Seiten lesen, Vokabeln, Laufen.</p>
            <button className="btn btn-primary" onClick={() => setEditing(null)}><Icon name="plus" />Erste Routine anlegen</button>
          </section>
        )}

        {data && data.habits.length > 0 && (
          <>
            <div className="hab-top">
              <StreakCard data={data} />
              <HeatMap days={data.heat} rate={data.summary.day_rate} />
            </div>
            <HabitTable data={data} onEdit={setEditing} onError={setToast} />
            {hint && (
              <div className="card hab-tip"><Icon name="bulb" /><span><b>{hint.title}</b> {hint.text}</span></div>
            )}
          </>
        )}

        {data && data.archived.length > 0 && <Archive habits={data.archived} onToast={setToast} onEdit={setEditing} />}
      </main>

      {editing !== undefined && (
        <HabitDialog
          habit={editing}
          onClose={() => setEditing(undefined)}
          onDone={(message) => {
            setEditing(undefined)
            setToast(message)
          }}
        />
      )}
      {toast && <div className="toast" role="status"><span>{toast}</span></div>}
    </>
  )
}

function StreakCard({ data }: { data: Habits }) {
  const s = data.summary
  const days = (n: number) => (n === 1 ? 'Tag' : 'Tage')
  return (
    <section className="card streak-card" aria-label="Streak">
      <div className="row">
        <div title="Tage in Folge mit mindestens einer erledigten Routine">
          <div className="eyebrow"><Icon name="flame" />Aktuelle Streak</div>
          <div className="big"><span className="num">{s.streak}</span><span className="meta">{days(s.streak)}</span></div>
        </div>
        <div className="right">
          <div className="eyebrow">Rekord</div>
          <div className="mid"><span className="num">{s.best_streak}</span> <span className="meta">{days(s.best_streak)}</span></div>
        </div>
      </div>
      <WeekDots weekStart={data.week_start} today={data.today} done={s.days_done} />
      <div className="foot">
        <div>
          <div className="meta">Diese Woche</div>
          <div><span className="num">{s.week_done}</span> <span className="meta">von {s.week_expected}</span></div>
        </div>
        <div>
          <div className="meta">Stärkster Tag</div>
          {s.best_weekday
            ? <div><span className="num">{WEEKDAYS[s.best_weekday - 1]}</span> <span className="meta">{s.best_weekday_rate} %</span></div>
            : <div className="meta later">ab zwei Wochen</div>}
        </div>
      </div>
    </section>
  )
}

function HabitTable({ data, onEdit, onError }: { data: Habits; onEdit: (h: Habit) => void; onError: (m: string) => void }) {
  const check = useCheckHabit()
  const { data: courses } = useCourses()
  const days = weekKeys(data.week_start)

  return (
    <section className="card hab-table" aria-label="Diese Woche">
      <div className="hab h" aria-hidden="true">
        <span>Routine</span>
        {days.map((d, i) => <span key={d} className={d === data.today ? 'today' : undefined}>{WEEKDAYS[i]}</span>)}
        <span>Streak</span>
        <span className="rate">Quote</span>
      </div>
      {data.habits.map((h) => {
        const course = courses?.find((c) => c.id === h.course_id)
        return (
          <div key={h.id} className="hab">
            <button className="t" onClick={() => onEdit(h)} aria-label={`${h.title} bearbeiten`}>
              <b>{h.title}</b>
              <span className="meta">
                {habitSub(h)}
                {course && <span className="crs"><i className="dot" style={{ background: courseColor(course.color) }} />{course.short_name || course.name}</span>}
              </span>
            </button>
            {days.map((d, i) => {
              const on = h.week_done.includes(d)
              const future = d > data.today
              return (
                <button
                  key={d}
                  className={`hk${on ? ' on' : ''}${future ? ' f' : ''}${d === data.today ? ' today' : ''}`}
                  role="checkbox"
                  aria-checked={on}
                  aria-label={`${h.title}, ${WEEKDAY_LONG[i]}`}
                  disabled={future}
                  onClick={() => check.mutate({ id: h.id, day: d, done: !on }, { onError: (e) => onError(e.message) })}
                >
                  {on && <Icon name="check" />}
                </button>
              )
            })}
            <span className="streak" title={`${h.streak} ${streakUnit(h)} in Folge, Rekord ${h.best_streak}`}>
              <Icon name="flame" /><span className="num">{h.streak}</span>
              {h.frequency === 'weekly' && <span className="meta">Wo.</span>}
              <span className="sr-only">{streakUnit(h)} Streak</span>
            </span>
            <span className="num rate" title="geschafft / vorgesehen, höchstens die letzten 26 Wochen">
              {h.rate === null ? '–' : `${h.rate} %`}
            </span>
          </div>
        )
      })}
    </section>
  )
}

function Archive({ habits, onToast, onEdit }: { habits: Habit[]; onToast: (m: string) => void; onEdit: (h: Habit) => void }) {
  const save = useSaveHabit()
  return (
    <details className="hab-archive">
      <summary>Archiviert ({habits.length})</summary>
      <ul className="card">
        {habits.map((h) => (
          <li key={h.id}>
            <button className="t" onClick={() => onEdit(h)}><b>{h.title}</b><span className="meta">{habitSub(h)}</span></button>
            <button className="btn btn-ghost sm" disabled={save.isPending}
              onClick={() => save.mutate(
                { id: h.id, input: { archived: false } },
                { onSuccess: () => onToast(`„${h.title}“ ist wieder aktiv`), onError: (e) => onToast(e.message) },
              )}>
              <Icon name="reset" />Zurückholen
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
