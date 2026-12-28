import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { type StudyBlock, useCalendar, useSaveBlock } from '../../api/calendar'
import { useCourses, useWeakTopics } from '../../api/courses'
import { useHabits } from '../../api/habits'
import { useMe, useTasks, useToggleTask } from '../../api/queries'
import type { Course, Task } from '../../api/types'
import { Icon } from '../../components/Icon'
import { addDays, fmtTime, isSameDay, startOfDay, startOfWeek } from '../../lib/dates'
import { dayKey } from '../calendar/model'
import { courseColor, PRIORITY_LABEL } from '../../lib/labels'
import { useNow } from '../../lib/useNow'
import { TaskDialog } from '../tasks/TaskDialog'
import { daysUntil, LEVEL_LABEL } from '../learn/format'
import { type CalItem, combine, toItems } from '../calendar/model'
import { useStartFocus } from '../focus/useFocus'
import { HabitsCard } from '../habits/HabitsCard'
import { DayTimeline, type TimelineEntry } from './DayTimeline'

const PRIO_ORDER = { high: 0, mid: 1, low: 2 } as const

/** Überfällig = Fälligkeit vor heute (wie im Backend und auf der Aufgaben-Seite). */
const fromEarlierDay = (t: Task, now: Date) => !!t.due_at && new Date(t.due_at) < startOfDay(now)

/** URL-Zusatz für die Tagesansicht im Kalender (heute braucht keinen) */
const dayKeyOf = (d: Date, now: Date) => (isSameDay(d, now) ? '' : `&datum=${dayKey(d)}`)

function greeting(now: Date): string {
  const h = now.getHours()
  if (h < 5) return 'Gute Nacht'
  if (h < 11) return 'Guten Morgen'
  if (h < 18) return 'Guten Tag'
  return 'Guten Abend'
}

export function TodayPage() {
  const now = useNow()
  const navigate = useNavigate()
  const me = useMe()
  const today = useTasks({ view: 'today', status: 'all' })
  const week = useTasks({ view: 'week', status: 'done' })
  const courses = useCourses()
  const dayStart = startOfDay(now)
  const cal = useCalendar(dayStart, addDays(dayStart, 1))
  const habits = useHabits()
  const toggle = useToggleTask()
  const [creating, setCreating] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  // „N“ legt eine Aufgabe an (wie auf der Aufgaben-Seite)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return
      if (el.closest('input, textarea, select, [contenteditable], dialog')) return
      e.preventDefault()
      setCreating(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tasks = useMemo(() => today.data ?? [], [today.data])
  const open = useMemo(
    () =>
      tasks
        .filter((t) => !t.done)
        .sort(
          (a, b) =>
            Number(fromEarlierDay(b, now)) - Number(fromEarlierDay(a, now)) ||
            PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority] ||
            (a.due_at ?? '').localeCompare(b.due_at ?? ''),
        ),
    [tasks, now],
  )
  const done = useMemo(
    () => tasks.filter((t) => t.done).sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? '')),
    [tasks],
  )

  const calItems = useMemo(
    () => toItems(cal.data, courses.data ?? []).filter((i) => i.kind !== 'deadline'),
    [cal.data, courses.data],
  )
  const toEntry = (i: CalItem): TimelineEntry => ({
    key: i.key, title: i.title, sub: i.sub, start: i.start, end: i.allDay ? null : i.end, color: i.color, done: i.done || i.skipped,
    onOpen: () => navigate(`/kalender?ansicht=tag${dayKeyOf(i.start, now)}`),
  })
  const timeline: TimelineEntry[] = [
    ...calItems.filter((i) => !i.allDay).map(toEntry),
    ...tasks
      .filter((t) => t.due_at && !t.due_all_day && isSameDay(new Date(t.due_at), now))
      .map((t) => ({
        key: `t:${t.id}`, title: t.title, sub: t.course ? t.course.short_name || t.course.name : null,
        start: new Date(t.due_at!), end: null, color: 'var(--cat-task)', done: t.done,
        onOpen: () => navigate(`/aufgaben?aufgabe=${t.id}`),
      })),
    ...(habits.data?.habits ?? [])
      .filter((h) => h.remind_at && (h.due_today || h.done_today))
      .map((h) => ({
        key: `h:${h.id}`, title: h.title, sub: h.description,
        start: combine(habits.data!.today, h.remind_at!.slice(0, 5)), end: null, color: 'var(--cat-habit)', done: h.done_today,
        onOpen: () => navigate('/routinen'),
      })),
  ]
  const allDayEntries = calItems.filter((i) => i.allDay).map(toEntry)
  const events = calItems.filter((i) => i.kind === 'event')

  const name = me.data?.display_name?.split(' ')[0]
  const dateLabel = now.toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })

  const onToggle = (t: Task) =>
    toggle.mutate(
      { id: t.id, done: !t.done },
      { onError: (err) => setToast(err.message), onSuccess: () => !t.done && setToast(`„${t.title}“ erledigt`) },
    )

  return (
    <>
      <main className="main">
        <div className="top">
          <div>
            <div className="eyebrow">{dateLabel}</div>
            <h1>{greeting(now)}{name ? `, ${name}` : ''}</h1>
          </div>
          <div className="r">
            <button className="btn btn-primary" onClick={() => setCreating(true)} title="Neue Aufgabe (N)">
              <Icon name="plus" />
              Neu
            </button>
          </div>
        </div>

        {today.isError && (
          <div className="banner-note" role="alert">
            <Icon name="wifi-off" />
            <span><b>Dein Tag konnte nicht geladen werden.</b> {today.error.message}. Läuft das Backend?</span>
            <button className="btn btn-ghost" onClick={() => today.refetch()}>Erneut versuchen</button>
          </div>
        )}

        <Stats
          openCount={open.length}
          doneCount={done.length}
          events={events}
          courses={courses.data}
          now={now}
          loading={today.isPending}
        />

        <div className="today-grid">
          <DayTimeline entries={timeline} allDay={allDayEntries} now={now} />

          <div className="today-side">
            <section className="card pad today-list" aria-labelledby="todo-h">
              <div className="card-h">
                <h2 className="h-card" id="todo-h">Heute erledigen</h2>
                <Link className="link" to="/aufgaben?ansicht=heute">Alle<Icon name="chev-r" /></Link>
              </div>
              {today.isPending ? (
                <div className="todo-skel">{[0, 1, 2].map((i) => <span key={i} className="skeleton" />)}</div>
              ) : open.length === 0 && done.length === 0 ? (
                <div className="today-empty">
                  <p><b>Nichts fällig heute.</b></p>
                  <p className="meta">Plane etwas ein oder genieß den freien Tag.</p>
                  <button className="btn btn-ghost" onClick={() => setCreating(true)}><Icon name="plus" />Aufgabe</button>
                </div>
              ) : (
                <ul className="todo">
                  {open.length === 0 && <li className="todo-all-done"><Icon name="check" />Alles für heute erledigt.</li>}
                  {[...open, ...done].map((t) => <TodoItem key={t.id} task={t} now={now} onToggle={onToggle} />)}
                </ul>
              )}
            </section>
            <HabitsCard onError={setToast} />
          </div>

          <NextStudy courses={courses.data} now={now} blocks={(cal.data?.study_blocks ?? [])} />
          <WeekDone tasks={week.data ?? []} now={now} />
        </div>
      </main>

      {creating && (
        <TaskDialog
          task={null}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            setToast('Aufgabe angelegt')
          }}
        />
      )}
      {toast && <div className="toast" role="status"><span>{toast}</span></div>}
    </>
  )
}

// ---------- Kennzahlen oben ----------

function Stats({
  openCount, doneCount, events, courses, now, loading,
}: {
  openCount: number
  doneCount: number
  events: CalItem[]
  courses: Course[] | undefined
  now: Date
  loading: boolean
}) {
  const total = openCount + doneCount
  const upcoming = events.find((e) => !e.allDay && e.start >= now) ?? events.find((e) => e.allDay)
  const withTopics = (courses ?? []).filter((c) => c.topics_total > 0)
  const progress = withTopics.length
    ? Math.round(withTopics.reduce((n, c) => n + c.progress, 0) / withTopics.length)
    : null
  const exam = (courses ?? [])
    .filter((c) => c.exam_at && daysUntil(c.exam_at, now) >= 0)
    .sort((a, b) => a.exam_at!.localeCompare(b.exam_at!))[0]
  const examDays = exam ? daysUntil(exam.exam_at!, now) : null

  return (
    <section className="card stats" aria-label="Überblick">
      <div className="stat">
        <div className="lab"><Icon name="tasks" />Aufgaben heute</div>
        <div className="val"><span className="num">{loading ? '–' : doneCount}</span><span className="u">/ {total} erledigt</span></div>
        <div className="bar" aria-hidden="true"><i style={{ width: `${total ? (100 * doneCount) / total : 0}%` }} /></div>
      </div>
      <div className="stat">
        <div className="lab"><Icon name="cal" />Termine</div>
        <div className="val"><span className="num">{events.length}</span><span className="u">heute</span></div>
        <div className="sub">
          {upcoming
            ? <>nächster <b className="num-in">{upcoming.allDay ? 'ganztägig' : fmtTime(upcoming.start)}</b> · <Link to="/kalender">{upcoming.title}</Link></>
            : events.length ? 'keine weiteren heute' : <Link to="/kalender">Termin eintragen</Link>}
        </div>
      </div>
      <div className="stat">
        <div className="lab"><Icon name="learn" />Lernstand</div>
        <div className="val"><span className="num">{progress ?? '–'}</span>{progress !== null && <span className="u">%</span>}</div>
        <div className="sub">
          {progress !== null
            ? `Schnitt aus ${withTopics.length} ${withTopics.length === 1 ? 'Kurs' : 'Kursen'}`
            : <Link to="/lernen">Themen anlegen</Link>}
        </div>
      </div>
      <div className="stat">
        <div className="lab"><Icon name="cap" />Nächste Prüfung</div>
        {exam ? (
          <>
            <div className="val">
              <span className="num">{examDays === 0 ? 'Heute' : examDays}</span>
              {examDays !== 0 && <span className="u">{examDays === 1 ? 'Tag' : 'Tage'}</span>}
            </div>
            <div className="sub">
              <Link to={`/lernen/${exam.id}`}>{exam.short_name || exam.name}</Link>
              {' · '}{new Date(exam.exam_at!).toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'numeric' })}
            </div>
          </>
        ) : (
          <>
            <div className="val"><span className="num">–</span></div>
            <div className="sub">keine eingetragen</div>
          </>
        )}
      </div>
    </section>
  )
}

// ---------- Liste „Heute erledigen“ ----------

function TodoItem({ task: t, now, onToggle }: { task: Task; now: Date; onToggle: (t: Task) => void }) {
  const overdue = !t.done && fromEarlierDay(t, now)
  const missedToday = !t.done && !overdue && !!t.due_at && !t.due_all_day && new Date(t.due_at) < now
  let when: string | null = null
  if (t.done && t.done_at) when = `erledigt ${fmtTime(new Date(t.done_at))}`
  else if (overdue && t.due_at) {
    const d = new Date(t.due_at)
    when = `überfällig seit ${d.getDate()}.${d.getMonth() + 1}.`
  } else if (t.due_at && !t.due_all_day) when = `bis ${fmtTime(new Date(t.due_at))}`

  return (
    <li className={`todo-it${t.done ? ' done' : ''}`}>
      <button
        className={`cb${t.done ? ' on' : ''}`}
        role="checkbox"
        aria-checked={t.done}
        aria-label={t.done ? `„${t.title}“ wieder öffnen` : `„${t.title}“ erledigen`}
        onClick={() => onToggle(t)}
      >
        {t.done && <Icon name="check" />}
      </button>
      <div className="body">
        <Link className="ttl" to={`/aufgaben?aufgabe=${t.id}`}>{t.title}</Link>
        {(t.course || when) && (
          <div className="meta">
            {t.course && !t.done && <span><i className="dot" style={{ background: courseColor(t.course.color) }} />{t.course.short_name || t.course.name}</span>}
            {when && <span className={overdue || missedToday ? 'warn' : undefined}>{when}</span>}
          </div>
        )}
        {!t.done && t.subtasks_total > 0 && (
          <div className="sub-prog">
            <div className="bar" aria-hidden="true"><i style={{ width: `${(100 * t.subtasks_done) / t.subtasks_total}%` }} /></div>
            <span className="meta">{t.subtasks_done}/{t.subtasks_total}</span>
          </div>
        )}
      </div>
      {!t.done && t.priority !== 'low' && <span className={`pill p-${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span>}
    </li>
  )
}

// ---------- Als Nächstes lernen ----------

function NextStudy({ courses, now, blocks }: { courses: Course[] | undefined; now: Date; blocks: StudyBlock[] }) {
  const weak = useWeakTopics(1)
  const save = useSaveBlock()
  const startFocus = useStartFocus()
  const next = blocks
    .filter((b) => b.status === 'planned' && new Date(b.ends_at) > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0]
  if (next) {
    const c = courses?.find((x) => x.id === next.course_id)
    const running = new Date(next.starts_at) <= now
    return (
      <section className="focus-card">
        <div>
          <div className="eyebrow">
            {running ? 'Lernblock läuft' : 'Nächster Lernblock'} · {fmtTime(new Date(next.starts_at))} – {fmtTime(new Date(next.ends_at))}
          </div>
          <h3>{c ? c.name : next.title}</h3>
          <p>{c ? next.title : 'ohne Kurs'}</p>
        </div>
        <div className="acts">
          <button className="btn btn-primary" onClick={() => startFocus(
            { courseId: next.course_id, topicId: next.topic_id, blockId: next.id, title: next.title },
            (new Date(next.ends_at).getTime() - new Date(next.starts_at).getTime()) / 60_000,
          )}>
            <Icon name="play" />Fokus starten
          </button>
          <button className="icon-btn" disabled={save.isPending} aria-label="Lernblock erledigt" title="Erledigt"
            onClick={() => save.mutate({ id: next.id, input: { status: 'done' } })}>
            <Icon name="check" />
          </button>
          <Link className="icon-btn" to={`/kalender?eintrag=${next.id}`} aria-label="Lernblock verschieben" title="Verschieben"><Icon name="cal" /></Link>
        </div>
      </section>
    )
  }
  const topic = weak.data?.[0]
  const course = topic ? courses?.find((c) => c.id === topic.course_id) : undefined
  const days = course?.exam_at ? daysUntil(course.exam_at, now) : null

  if (!courses) return <section className="focus-card" aria-busy="true" />

  if (courses.length === 0) {
    return (
      <section className="focus-card">
        <div>
          <div className="eyebrow">Lernen</div>
          <h3>Leg deine Kurse an</h3>
          <p>Mit Themen pro Kurs siehst du hier, was du als Nächstes lernen solltest.</p>
        </div>
        <Link className="btn btn-primary" to="/lernen"><Icon name="plus" />Kurs anlegen</Link>
      </section>
    )
  }
  if (!topic) {
    return (
      <section className="focus-card">
        <div>
          <div className="eyebrow">Als Nächstes lernen</div>
          <h3>Alles verstanden</h3>
          <p>Kein Thema ist mehr offen oder nur gelesen. Zeit zum Wiederholen.</p>
        </div>
        <Link className="btn btn-ghost" to="/lernen">Zu den Kursen</Link>
      </section>
    )
  }
  return (
    <section className="focus-card">
      <div>
        <div className="eyebrow">
          Als Nächstes lernen{days !== null && days >= 0 ? ` · Prüfung ${days === 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Tagen`}` : ''}
        </div>
        <h3>{topic.title}</h3>
        <p>{topic.course.name} · {LEVEL_LABEL[topic.level]}</p>
      </div>
      <div className="acts">
        <button className="btn btn-primary" onClick={() => startFocus({ courseId: topic.course_id, topicId: topic.id, title: topic.title })}>
          <Icon name="play" />Fokus starten
        </button>
        <Link className="btn btn-ghost" to={`/lernen/${topic.course_id}`}>Zum Kurs</Link>
      </div>
    </section>
  )
}

// ---------- Erledigt diese Woche ----------

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

function WeekDone({ tasks, now }: { tasks: Task[]; now: Date }) {
  const monday = startOfWeek(now)
  const perDay = WEEKDAYS.map((_, i) => {
    const day = addDays(monday, i)
    return tasks.filter((t) => t.done_at && isSameDay(new Date(t.done_at), day)).length
  })
  const todayIdx = (now.getDay() + 6) % 7
  const max = Math.max(1, ...perDay)
  const total = perDay.reduce((a, b) => a + b, 0)

  return (
    <section className="card pad week-done" aria-labelledby="week-h">
      <div className="card-h">
        <h2 className="h-card" id="week-h">Diese Woche</h2>
        <span className="meta"><b className="num">{total}</b> erledigt</span>
      </div>
      <div className="wbars" role="img" aria-label={WEEKDAYS.map((d, i) => `${d}: ${perDay[i]}`).join(', ')}>
        {perDay.map((n, i) => (
          <div key={i} className={`wb${i === todayIdx ? ' today' : ''}${i > todayIdx || !n ? ' no-n' : ''}`}>
            <span className="n">{n || ''}</span>
            <i style={{ height: `${Math.max(n ? 12 : 4, (56 * n) / max)}px` }} />
            <span className="d">{WEEKDAYS[i]}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
