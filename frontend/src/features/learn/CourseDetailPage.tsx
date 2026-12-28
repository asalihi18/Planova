import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { useCourse, useTopicActions } from '../../api/courses'
import { ApiError } from '../../api/client'
import { useStudyTime } from '../../api/focus'
import { useNotes } from '../../api/notes'
import { useTasks } from '../../api/queries'
import type { CourseDetail, Level, Topic } from '../../api/types'
import { Icon } from '../../components/Icon'
import { dueLabel } from '../../lib/dates'
import { courseColor } from '../../lib/labels'
import { useNow } from '../../lib/useNow'
import { duration } from '../focus/format'
import { useStartFocus } from '../focus/useFocus'
import { noteDate } from '../notes/format'
import { CourseDialog } from './CourseDialog'
import { daysUntil, fmtEcts, fmtNumber, LEVEL_LABEL } from './format'
import { LevelBars } from './LevelBars'

const STATUS_LABEL = { active: null, completed: 'Abgeschlossen', archived: 'Archiviert' } as const

export function CourseDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const course = useCourse(id)
  const [editing, setEditing] = useState(false)

  if (course.isError) {
    const missing = course.error instanceof ApiError && course.error.status === 404
    return (
      <main className="main">
        <BackLink />
        <div className="card empty">
          <div className="ill"><Icon name="learn" /></div>
          <h3>{missing ? 'Kurs nicht gefunden' : 'Kurs konnte nicht geladen werden'}</h3>
          <p>{missing ? 'Vielleicht wurde er gelöscht.' : `${course.error.message}. Läuft das Backend?`}</p>
          {!missing && <button className="btn btn-ghost" onClick={() => course.refetch()}>Erneut versuchen</button>}
        </div>
      </main>
    )
  }
  if (course.isPending) {
    return (
      <main className="main" aria-busy="true">
        <BackLink />
        <span className="skeleton" style={{ width: 220, height: 34 }} />
        <div className="card pad"><span className="skeleton" style={{ width: '40%' }} /></div>
      </main>
    )
  }

  const c = course.data
  return (
    <>
      <main className="main">
        <Header course={c} onEdit={() => setEditing(true)} />
        <ProgressHero course={c} />
        <div className="course-cols">
          <Topics course={c} />
          <div className="course-side">
            <CourseTasks course={c} />
            <CourseNotes course={c} />
          </div>
        </div>
      </main>
      {editing && (
        <CourseDialog
          course={c}
          onClose={() => setEditing(false)}
          onSaved={() => setEditing(false)}
          onDeleted={(name) => navigate('/lernen', { replace: true, state: { toast: `„${name}“ gelöscht` } })}
        />
      )}
    </>
  )
}

function BackLink() {
  return (
    <Link to="/lernen" className="back-link"><Icon name="chev-l" />Lernen</Link>
  )
}

function Header({ course: c, onEdit }: { course: CourseDetail; onEdit: () => void }) {
  const startFocus = useStartFocus()
  const eyebrow = [c.ects !== null ? `${fmtEcts(c.ects)} ECTS` : null, c.semester].filter(Boolean).join(' · ')
  const sub = [c.lecturer, c.kind].filter(Boolean).join(' · ')
  return (
    <div className="top">
      <div>
        <BackLink />
        <div className="eyebrow course-eyebrow">
          <i className="dot" style={{ background: courseColor(c.color) }} />
          {eyebrow || 'Kurs'}
          {STATUS_LABEL[c.status] && <span className="pill p-low">{STATUS_LABEL[c.status]}</span>}
        </div>
        <h1>{c.name}</h1>
        {sub && <div className="meta sub">{sub}</div>}
      </div>
      <div className="r">
        {c.status === 'active' && (
          <button className="btn btn-ghost" onClick={() => startFocus({ courseId: c.id })}><Icon name="play" />Fokus</button>
        )}
        <button className="btn btn-ghost" onClick={onEdit}><Icon name="edit" />Bearbeiten</button>
      </div>
    </div>
  )
}

function ProgressHero({ course: c }: { course: CourseDetail }) {
  const now = useNow()
  const learned = useStudyTime().data?.courses.find((x) => x.course_id === c.id)?.total_minutes
  const exam = c.exam_at ? new Date(c.exam_at) : null
  const days = c.exam_at ? daysUntil(c.exam_at, now) : null
  const examText = exam
    ? exam.toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'short' }) +
      ' · ' + exam.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }) +
      (c.exam_location ? ` · ${c.exam_location}` : '')
    : null

  return (
    <section className="study-hero" aria-label="Fortschritt">
      <div className="row">
        {c.status === 'completed' ? (
          <div>
            <div className="eyebrow">Note</div>
            <div className="big"><span className="num">{c.grade !== null ? fmtNumber(c.grade) : '–'}</span>
              {c.target_grade !== null && <span className="of">Ziel {fmtNumber(c.target_grade)}</span>}</div>
          </div>
        ) : exam && days !== null && days >= 0 ? (
          <div>
            <div className="eyebrow">Prüfung · {examText}</div>
            <div className="big"><span className="num">{days === 0 ? 'Heute' : days}</span>{days > 0 && <span className="of">{days === 1 ? 'Tag' : 'Tage'}</span>}</div>
          </div>
        ) : (
          <div>
            <div className="eyebrow">{exam ? `Prüfung war · ${examText}` : 'Prüfung'}</div>
            <div className="big"><span className="of" style={{ marginLeft: 0 }}>{exam ? 'Note eintragen über „Bearbeiten“' : 'Noch kein Termin'}</span></div>
          </div>
        )}
        <div className="right">
          <div className="eyebrow">Fortschritt</div>
          <div className="big"><span className="num">{c.progress}</span><span className="of">%</span></div>
        </div>
      </div>
      <div className="bar light" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={c.progress} aria-label="Lernfortschritt">
        <i style={{ width: `${c.progress}%` }} />
      </div>
      <div className="row foot">
        <span>
          {c.topics_total
            ? `${c.topics_understood} von ${c.topics_total} Themen verstanden`
            : 'Füge Themen hinzu, um deinen Fortschritt zu sehen'}
          {!!learned && ` · ${duration(learned)} gelernt`}
        </span>
        {c.target_grade !== null && c.status !== 'completed' && <span>Ziel-Note {fmtNumber(c.target_grade)}</span>}
      </div>
    </section>
  )
}

function Topics({ course }: { course: CourseDetail }) {
  const { add, update, remove } = useTopicActions(course.id)
  const [draft, setDraft] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const title = draft.trim()
    if (!title) return
    add.mutate(title, { onSuccess: () => setDraft('') })
  }

  const counts = [0, 1, 2, 3].map((l) => course.topics.filter((t) => t.level === l).length)

  return (
    <section className="card pad" aria-labelledby="topics-h">
      <div className="card-h">
        <h2 className="h-card" id="topics-h">Themen</h2>
        {course.topics.length > 0 && (
          <span className="meta">{counts.map((n, l) => (n ? `${n} ${LEVEL_LABEL[l as Level]}` : null)).filter(Boolean).join(' · ')}</span>
        )}
      </div>
      {course.topics.length === 0 ? (
        <p className="meta topics-empty">
          Noch keine Themen. Trag die Kapitel oder Stoffgebiete ein und markiere mit den drei Balken, wie weit du bist:
          gelesen, verstanden, wiederholt.
        </p>
      ) : (
        <ul className="topics">
          {course.topics.map((t) =>
            editId === t.id ? (
              <TopicEdit
                key={t.id}
                topic={t}
                onDone={(title) => {
                  setEditId(null)
                  if (title && title !== t.title) update.mutate({ id: t.id, changes: { title } })
                }}
              />
            ) : (
              <li key={t.id} className="topic">
                <div className="t">
                  <b>{t.title}</b>
                  <span className="meta">{LEVEL_LABEL[t.level]}{t.last_reviewed_at ? ` · ${reviewed(t.last_reviewed_at)}` : ''}</span>
                </div>
                <div className="topic-acts">
                  <button className="icon-btn sm" onClick={() => setEditId(t.id)} aria-label={`„${t.title}“ umbenennen`}><Icon name="edit" /></button>
                  <button className="icon-btn sm danger" onClick={() => remove.mutate(t.id)} aria-label={`„${t.title}“ löschen`}><Icon name="trash" /></button>
                </div>
                <LevelBars level={t.level} title={t.title} onChange={(level) => update.mutate({ id: t.id, changes: { level } })} />
              </li>
            ),
          )}
        </ul>
      )}
      <form className="chk add topic-add" onSubmit={submit}>
        <Icon name="plus" />
        <label htmlFor="new-topic" className="sr-only">Neues Thema</label>
        <input id="new-topic" ref={inputRef} placeholder="Thema hinzufügen" maxLength={200} value={draft}
          onChange={(e) => setDraft(e.target.value)} disabled={add.isPending} />
        {draft.trim() && <button type="submit" className="btn btn-ghost sm">Hinzufügen</button>}
      </form>
      {(add.isError || update.isError || remove.isError) && (
        <p className="meta err-line" role="alert">{(add.error ?? update.error ?? remove.error)?.message}</p>
      )}
    </section>
  )
}

function TopicEdit({ topic, onDone }: { topic: Topic; onDone: (title: string | null) => void }) {
  const [value, setValue] = useState(topic.title)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.select(), [])
  return (
    <li className="topic editing">
      <input
        ref={ref}
        className="inp-sub"
        aria-label="Thema umbenennen"
        value={value}
        maxLength={200}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => onDone(value.trim() || null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onDone(value.trim() || null)
          if (e.key === 'Escape') onDone(null)
        }}
      />
    </li>
  )
}

function reviewed(iso: string): string {
  const d = daysUntil(iso)
  if (d === 0) return 'heute'
  if (d === -1) return 'gestern'
  if (d > -7) return `vor ${-d} Tagen`
  return new Date(iso).toLocaleDateString('de-AT', { day: 'numeric', month: 'short' })
}

function CourseTasks({ course }: { course: CourseDetail }) {
  const tasks = useTasks({ view: 'all', status: 'open', course_id: course.id })
  const now = useNow()
  const list = tasks.data ?? []
  return (
    <section className="card pad" aria-labelledby="ctasks-h">
      <div className="card-h">
        <h2 className="h-card" id="ctasks-h">Aufgaben</h2>
        <Link className="link" to={`/aufgaben?kurs=${course.id}`}>Alle<Icon name="chev-r" /></Link>
      </div>
      {tasks.isPending ? (
        <span className="skeleton" style={{ width: '70%' }} />
      ) : list.length === 0 ? (
        <p className="meta">Keine offenen Aufgaben für diesen Kurs.</p>
      ) : (
        <ul className="mini-tasks">
          {list.slice(0, 6).map((t) => (
            <li key={t.id}>
              <Link to={`/aufgaben?kurs=${course.id}&aufgabe=${t.id}`}>
                <span className="t">{t.title}</span>
                {t.due_at && <span className="meta">{dueLabel(t.due_at, t.due_all_day, now)}</span>}
              </Link>
            </li>
          ))}
          {list.length > 6 && <li className="meta more">+ {list.length - 6} weitere</li>}
        </ul>
      )}
    </section>
  )
}

function CourseNotes({ course }: { course: CourseDetail }) {
  const notes = useNotes({ course_id: course.id })
  const list = notes.data?.items ?? []
  return (
    <section className="card pad" aria-labelledby="cnotes-h">
      <div className="card-h">
        <h2 className="h-card" id="cnotes-h">Notizen</h2>
        <Link className="link" to={`/notizen?kurs=${course.id}`}>Alle<Icon name="chev-r" /></Link>
      </div>
      {notes.isPending ? (
        <span className="skeleton" style={{ width: '70%' }} />
      ) : list.length === 0 ? (
        <p className="meta">Noch keine Notizen zu diesem Kurs.</p>
      ) : (
        <ul className="mini-tasks">
          {list.slice(0, 5).map((n) => (
            <li key={n.id}>
              <Link to={`/notizen/${n.id}?kurs=${course.id}`}>
                <span className="t">{n.title || 'Ohne Titel'}</span>
                <span className="meta">{noteDate(n.updated_at)}</span>
              </Link>
            </li>
          ))}
          {list.length > 5 && <li className="meta more">+ {list.length - 5} weitere</li>}
        </ul>
      )}
    </section>
  )
}
