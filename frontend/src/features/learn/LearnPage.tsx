import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'

import { useCourses, useSetTopicLevel, useWeakTopics } from '../../api/courses'
import { useStudyTime } from '../../api/focus'
import { useMe } from '../../api/queries'
import type { Course } from '../../api/types'
import { Icon } from '../../components/Icon'
import { courseColor } from '../../lib/labels'
import { useNow } from '../../lib/useNow'
import { StudyTimeCard } from '../focus/WeekBars'
import { CourseDialog } from './CourseDialog'
import { examLabel, fmtEcts, fmtNumber, LEVEL_LABEL, mainSemester, semesterLong, studyStats } from './format'
import { LevelBars } from './LevelBars'

const VIEWS = [
  { key: 'aktiv', label: 'Aktiv', status: 'active' },
  { key: 'abgeschlossen', label: 'Abgeschlossen', status: 'completed' },
  { key: 'archiv', label: 'Archiv', status: 'archived' },
] as const

export function LearnPage() {
  const [params, setParams] = useSearchParams()
  const view = VIEWS.find((v) => v.key === params.get('ansicht')) ?? VIEWS[0]
  const navigate = useNavigate()
  const now = useNow()

  const all = useCourses('all')
  const me = useMe()
  const weak = useWeakTopics(5)
  const time = useStudyTime()
  const [creating, setCreating] = useState(false)
  const location = useLocation()
  const [toast, setToast] = useState<string | null>(() => (location.state as { toast?: string } | null)?.toast ?? null)
  // Hinweis nur einmal zeigen (nicht nach Neuladen erneut)
  useEffect(() => {
    if (location.state) navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location, navigate])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  const courses = useMemo(() => (all.data ?? []).filter((c) => c.status === view.status), [all.data, view.status])
  const active = useMemo(() => (all.data ?? []).filter((c) => c.status === 'active'), [all.data])
  const stats = useMemo(() => studyStats(all.data ?? []), [all.data])
  const exams = useMemo(
    () =>
      active
        .filter((c) => c.exam_at && new Date(c.exam_at) >= now)
        .sort((a, b) => a.exam_at!.localeCompare(b.exam_at!))
        .slice(0, 4),
    [active, now],
  )
  const semester = semesterLong(mainSemester(active))
  const goal = me.data?.ects_goal ?? 180
  const target = me.data?.target_grade ?? null

  return (
    <>
      <main className="main">
        <div className="top">
          <div>
            <div className="eyebrow">{semester ?? ' '}</div>
            <h1>Lernen</h1>
          </div>
          <div className="r">
            <Link className="btn btn-ghost" to="/fokus"><Icon name="play" />Fokus</Link>
            <button className="btn btn-primary" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              Kurs
            </button>
          </div>
        </div>

        {all.isError && (
          <div className="banner-note" role="alert">
            <Icon name="wifi-off" />
            <span><b>Kurse konnten nicht geladen werden.</b> {all.error.message}. Läuft das Backend?</span>
            <button className="btn btn-ghost" onClick={() => all.refetch()}>Erneut versuchen</button>
          </div>
        )}

        <div className="learn-top">
          <section className="study-hero" aria-label="Studienfortschritt">
            <div className="row">
              <div>
                <div className="eyebrow">Studienfortschritt</div>
                <div className="big"><span className="num">{fmtEcts(stats.ects)}</span><span className="of">/ {goal} ECTS</span></div>
              </div>
              <div className="right">
                <div className="eyebrow">Schnitt</div>
                <div className="big"><span className="num">{stats.average !== null ? fmtNumber(stats.average) : '–'}</span></div>
              </div>
            </div>
            <div className="bar light" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={stats.ects} aria-label="ECTS erreicht">
              <i style={{ width: `${Math.min(100, (100 * stats.ects) / goal)}%` }} />
            </div>
            <div className="row foot">
              <span>
                {stats.ects >= goal ? 'Ziel erreicht' : `noch ${fmtEcts(goal - stats.ects)} ECTS`}
                {me.data?.semester_no ? ` · ${me.data.semester_no}. Semester` : ''}
              </span>
              <span>
                {stats.average === null
                  ? 'noch keine Noten'
                  : target !== null
                    ? stats.average <= target ? `Ziel Ø ${fmtNumber(target)} erreicht` : `Ziel Ø ${fmtNumber(target)}`
                    : `${stats.completed} ${stats.completed === 1 ? 'Kurs' : 'Kurse'} abgeschlossen`}
              </span>
            </div>
          </section>

          {time.data && <StudyTimeCard data={time.data} />}

          <section className="card pad exams" aria-labelledby="exams-h">
            <div className="card-h"><h2 className="h-card" id="exams-h">Nächste Prüfungen</h2></div>
            {exams.length === 0 ? (
              <p className="meta">Keine Prüfungstermine eingetragen. Du kannst sie beim Kurs ergänzen.</p>
            ) : (
              <ul>
                {exams.map((c) => {
                  const d = new Date(c.exam_at!)
                  const label = examLabel(c.exam_at!, now)
                  return (
                    <li key={c.id}>
                      <Link to={`/lernen/${c.id}`}>
                        <span className="date"><b className="num">{d.getDate()}</b>{d.toLocaleDateString('de-AT', { month: 'short' })}</span>
                        <span className="t"><b>{c.short_name || c.name}</b><span className="meta">{c.exam_location || d.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })}</span></span>
                        <span className={`pill ${label.soon ? 'p-high' : 'p-low'}`}>{label.text.replace('Prüfung ', '')}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="card-h">
          <h2 className="h-card">{view.key === 'aktiv' ? 'Meine Kurse' : view.label}</h2>
          <div className="seg" role="group" aria-label="Kurse anzeigen">
            {VIEWS.map((v) => (
              <button key={v.key} aria-pressed={v.key === view.key} onClick={() => setParams(v.key === 'aktiv' ? {} : { ansicht: v.key })}>
                {v.label}
              </button>
            ))}
          </div>
        </div>

        {all.isPending ? (
          <div className="course-grid" aria-busy="true">
            {[0, 1, 2, 3].map((i) => <div key={i} className="card course-card skeleton-card"><span className="skeleton" style={{ width: '60%' }} /><span className="skeleton" style={{ width: '80%', height: 18 }} /><span className="skeleton" style={{ width: '30%', height: 26 }} /></div>)}
          </div>
        ) : courses.length === 0 ? (
          <div className="card empty">
            <div className="ill"><Icon name="learn" /></div>
            {view.key === 'aktiv' ? (
              <>
                <h3>Noch keine Kurse</h3>
                <p>Leg deine Lehrveranstaltungen an. Mit Themen siehst du, wie weit du mit dem Stoff bist.</p>
                <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" />Ersten Kurs anlegen</button>
              </>
            ) : (
              <>
                <h3>{view.key === 'archiv' ? 'Das Archiv ist leer' : 'Noch nichts abgeschlossen'}</h3>
                <p>{view.key === 'archiv' ? 'Archivierte Kurse erscheinen hier und nicht mehr in der Seitenleiste.' : 'Setze einen Kurs auf „Abgeschlossen“ und trag die Note ein, dann zählt er zu deinen ECTS.'}</p>
              </>
            )}
          </div>
        ) : (
          <div className="course-grid">
            {courses.map((c) => <CourseCard key={c.id} course={c} now={now} />)}
          </div>
        )}

        {view.key === 'aktiv' && (weak.data?.length ?? 0) > 0 && <WeakTopics topics={weak.data!} />}
      </main>

      {creating && (
        <CourseDialog
          course={null}
          onClose={() => setCreating(false)}
          onSaved={(c) => {
            setCreating(false)
            navigate(`/lernen/${c.id}`)
          }}
        />
      )}
      {toast && <div className="toast" role="status"><span>{toast}</span></div>}
    </>
  )
}

function CourseCard({ course: c, now }: { course: Course; now: Date }) {
  const color = courseColor(c.color)
  const exam = c.exam_at ? examLabel(c.exam_at, now) : null
  const meta = [c.ects !== null ? `${fmtEcts(c.ects)} ECTS` : null, c.lecturer].filter(Boolean).join(' · ')
  return (
    <Link to={`/lernen/${c.id}`} className="card course-card" style={{ '--cc': color } as React.CSSProperties}>
      <span className="meta">{meta || c.semester || ' '}</span>
      <h3>{c.name}</h3>
      {c.status === 'completed' ? (
        <div className="pct"><span className="num">{c.grade !== null ? fmtNumber(c.grade) : '–'}</span><span className="meta">Note</span></div>
      ) : (
        <>
          <div className="pct"><span className="num">{c.progress}</span><span className="meta">%</span></div>
          <div className="bar" aria-hidden="true"><i style={{ width: `${c.progress}%` }} /></div>
        </>
      )}
      <span className="meta">
        {c.topics_total ? `${c.topics_understood}/${c.topics_total} Themen` : 'Noch keine Themen'}
        {c.open_tasks ? ` · ${c.open_tasks} offen` : ''}
      </span>
      {exam && !exam.past && c.status === 'active' && <span className={`pill ${exam.soon ? 'p-high' : 'p-low'}`}>{exam.text}</span>}
    </Link>
  )
}

function WeakTopics({ topics }: { topics: NonNullable<ReturnType<typeof useWeakTopics>['data']> }) {
  const setLevel = useSetTopicLevel()
  return (
    <section className="card pad" aria-labelledby="weak-h">
      <div className="card-h"><h2 className="h-card" id="weak-h">Schwache Themen</h2><span className="meta">noch nicht verstanden · Prüfung zuerst</span></div>
      <ul className="topics">
        {topics.map((t) => (
          <li key={t.id} className="topic">
            <Link className="t" to={`/lernen/${t.course_id}`}>
              <b>{t.title}</b>
              <span className="meta"><i className="dot" style={{ background: courseColor(t.course.color) }} />{t.course.short_name || t.course.name} · {LEVEL_LABEL[t.level]}</span>
            </Link>
            <LevelBars level={t.level} title={t.title} disabled={setLevel.isPending} onChange={(level) => setLevel.mutate({ id: t.id, level })} />
          </li>
        ))}
      </ul>
    </section>
  )
}
