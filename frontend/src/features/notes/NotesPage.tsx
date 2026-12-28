import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'

import { ApiError } from '../../api/client'
import { useCourses } from '../../api/courses'
import { type NoteFilter, type NoteListItem, useCreateNote, useNote, useNotes } from '../../api/notes'
import type { Course } from '../../api/types'
import { Icon } from '../../components/Icon'
import { courseColor } from '../../lib/labels'
import { noteDate } from './format'
import { NoteEditor } from './NoteEditor'

const WIDE = '(min-width: 821px)'

export default function NotesPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const filter: NoteFilter = {
    q: params.get('q') ?? undefined,
    pinned: params.has('angeheftet') || undefined,
    course_id: params.get('kurs') ?? undefined,
    tag: params.get('tag') ?? undefined,
  }
  const filtered = Object.values(filter).some(Boolean)
  const notes = useNotes(filter)
  const { data: courses } = useCourses()
  const create = useCreateNote()
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(t)
  }, [toast])

  // Am großen Bildschirm gleich die oberste Notiz zeigen
  const firstId = notes.isPlaceholderData ? undefined : notes.data?.items[0]?.id
  useEffect(() => {
    if (!id && !filter.q && firstId && window.matchMedia(WIDE).matches) {
      navigate({ pathname: `/notizen/${firstId}`, search: location.search }, { replace: true })
    }
  }, [id, firstId, filter.q, location.search, navigate])

  const setParam = useCallback((key: string, value: string | null) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value === null) next.delete(key)
      else next.set(key, value)
      return next
    }, { replace: true })
  }, [setParams])

  const courseId = filter.course_id ?? null
  const items = notes.data?.items
  const { mutate: createNote, isPending: creating } = create
  const addNote = useCallback(() => {
    if (creating) return
    const open = (noteId: string) =>
      navigate({ pathname: `/notizen/${noteId}`, search: courseId ? `?kurs=${courseId}` : '' }, { state: { focus: true } })
    // Eine noch leere Notiz weiterverwenden statt leere anzusammeln
    const blank = items?.find((n) => !n.title && !n.excerpt && !n.tags.length && n.course_id === courseId)
    if (blank) return open(blank.id)
    createNote({ course_id: courseId }, { onSuccess: (n) => open(n.id), onError: (e) => setToast(e.message) })
  }, [creating, createNote, items, courseId, navigate])

  // „N“ legt eine Notiz an
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return
      if (el.closest('input, textarea, select, [contenteditable], dialog')) return
      e.preventDefault()
      addNote()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [addNote])

  const pinned = items?.filter((n) => n.pinned) ?? []
  const recent = items?.filter((n) => !n.pinned) ?? []
  const row = (n: NoteListItem) => (
    <NoteRow key={n.id} note={n} selected={n.id === id} search={location.search} course={courses?.find((c) => c.id === n.course_id)} />
  )

  return (
    <>
      <main className={`main notes${id ? ' open' : ''}`}>
        <section className="notes-col" aria-label="Alle Notizen">
          <div className="notes-head">
            <div className="ttl">
              <h1>Notizen</h1>
              <button className="btn btn-primary round" onClick={addNote} disabled={creating} aria-label="Neue Notiz" title="Neue Notiz (N)">
                <Icon name="plus" />
              </button>
            </div>
            <NoteSearch value={filter.q ?? ''} onChange={(q) => setParam('q', q || null)} />
            <div className="chips">
              <button className="chip" aria-pressed={!filtered} onClick={() => setParams({}, { replace: true })}>
                Alle{notes.data && <span className="c">{notes.data.total}</span>}
              </button>
              <button className="chip" aria-pressed={!!filter.pinned} onClick={() => setParam('angeheftet', filter.pinned ? null : '1')}>
                Angeheftet
              </button>
              {!!courses?.length && (
                <label className={`chip chip-select${courseId ? ' on' : ''}`}>
                  <span className="sr-only">Nach Kurs filtern</span>
                  <select value={courseId ?? ''} onChange={(e) => setParam('kurs', e.target.value || null)}>
                    <option value="">Kurse</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.short_name || c.name}</option>)}
                  </select>
                  <Icon name="chev-d" />
                </label>
              )}
              {filter.tag && (
                <button className="chip" aria-pressed onClick={() => setParam('tag', null)} aria-label={`Filter #${filter.tag} entfernen`}>
                  #{filter.tag}<Icon name="x" />
                </button>
              )}
            </div>
          </div>

          <div className="notes-list">
            {notes.isError && (
              <div className="banner-note" role="alert">
                <Icon name="wifi-off" />
                <span><b>Notizen konnten nicht geladen werden.</b> {notes.error.message}.</span>
                <button className="btn btn-ghost" onClick={() => notes.refetch()}>Erneut</button>
              </div>
            )}
            {notes.isPending && [0, 1, 2].map((i) => (
              <div key={i} className="note"><span className="skeleton" /><span className="skeleton" style={{ width: '70%' }} /></div>
            ))}
            {pinned.length > 0 && <><h2 className="sec-h">Angeheftet</h2><ul>{pinned.map(row)}</ul></>}
            {recent.length > 0 && <>{pinned.length > 0 && <h2 className="sec-h">Zuletzt</h2>}<ul>{recent.map(row)}</ul></>}
            {items?.length === 0 && (
              filtered
                ? <p className="meta none">Keine Notiz passt dazu.</p>
                : (
                  <div className="empty">
                    <div className="ill"><Icon name="notes" /></div>
                    <h3>Noch keine Notizen</h3>
                    <p>Mitschriften, Zusammenfassungen, Ideen: Alles wird beim Schreiben automatisch gespeichert.</p>
                    <button className="btn btn-primary" onClick={addNote} disabled={creating}><Icon name="plus" />Erste Notiz schreiben</button>
                  </div>
                )
            )}
          </div>
        </section>

        <section className="note-pane" aria-label="Notiz">
          {id
            ? <NotePane key={id} id={id} courses={courses ?? []} onTag={(t) => setParams({ tag: t }, { replace: true })} onDeleted={(title) => {
                setToast(`„${title || 'Ohne Titel'}“ gelöscht`)
                navigate({ pathname: '/notizen', search: location.search }, { replace: true })
              }} />
            : !!items?.length && <p className="meta pick">Wähle links eine Notiz aus.</p>}
        </section>
      </main>
      {toast && <div className="toast" role="status"><span>{toast}</span></div>}
    </>
  )
}

function NoteRow({ note: n, selected, search, course }: { note: NoteListItem; selected: boolean; search: string; course?: Course }) {
  return (
    <li>
      <Link className={`note${selected ? ' sel' : ''}`} to={{ pathname: `/notizen/${n.id}`, search }} aria-current={selected || undefined}>
        <span className="nt"><b>{n.title || 'Ohne Titel'}</b><time dateTime={n.updated_at}>{noteDate(n.updated_at)}</time></span>
        <span className="ex">{n.excerpt || 'Noch leer'}</span>
        {(course || n.tags.length > 0 || n.pinned) && (
          <span className="nf">
            {course && <span className="tag"><i className="dot" style={{ background: courseColor(course.color) }} /><span>{course.short_name || course.name}</span></span>}
            {n.tags.slice(0, 3).map((t) => <span key={t} className="tagp">#{t}</span>)}
            {n.tags.length > 3 && <span className="meta">+{n.tags.length - 3}</span>}
            {n.pinned && <span className="pin"><Icon name="pushpin" /><span className="sr-only">angeheftet</span></span>}
          </span>
        )}
      </Link>
    </li>
  )
}

function NoteSearch({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const [text, setText] = useState(value)
  // Von außen geleert (z. B. „Alle“)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    if (value !== text.trim()) setText(value)
  }
  useEffect(() => {
    if (text.trim() === value) return
    const t = window.setTimeout(() => onChange(text.trim()), 250)
    return () => window.clearTimeout(t)
  }, [text, value, onChange])
  return (
    <div className="box notes-search">
      <Icon name="search" />
      <label htmlFor="note-search" className="sr-only">Notizen durchsuchen</label>
      <input id="note-search" type="search" placeholder="Notizen durchsuchen" maxLength={200} value={text}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setText('')} />
    </div>
  )
}

function NotePane({ id, courses, onTag, onDeleted }: {
  id: string
  courses: Course[]
  onTag: (tag: string) => void
  onDeleted: (title: string) => void
}) {
  const note = useNote(id)
  const location = useLocation()
  const back = <Link className="back-link" to={{ pathname: '/notizen', search: location.search }}><Icon name="chev-l" />Notizen</Link>

  if (note.data) {
    return (
      <NoteEditor note={note.data} courses={courses} back={back} onTag={onTag} onDeleted={onDeleted}
        focusTitle={!!(location.state as { focus?: boolean } | null)?.focus} />
    )
  }
  if (note.isError) {
    const missing = note.error instanceof ApiError && [404, 422].includes(note.error.status)
    return (
      <div>
        {back}
        <div className="empty">
          <div className="ill"><Icon name="notes" /></div>
          <h3>{missing ? 'Notiz nicht gefunden' : 'Notiz konnte nicht geladen werden'}</h3>
          <p>{missing ? 'Vielleicht wurde sie gelöscht.' : `${note.error.message}. Läuft das Backend?`}</p>
          {!missing && <button className="btn btn-ghost" onClick={() => note.refetch()}>Erneut versuchen</button>}
        </div>
      </div>
    )
  }
  return <div className="note-skel" aria-busy="true"><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /></div>
}
