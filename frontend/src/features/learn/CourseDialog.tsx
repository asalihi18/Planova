import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'

import { ApiError } from '../../api/client'
import { useCreateCourse, useDeleteCourse, useUpdateCourse } from '../../api/courses'
import type { Course, CourseDetail, CourseInput, CourseStatus } from '../../api/types'
import { Icon } from '../../components/Icon'
import { fromLocalInput, toLocalInput } from '../../lib/dates'
import { courseColor } from '../../lib/labels'
import { COLOR_NAME, COURSE_COLORS, currentSemester, fmtNumber, parseDecimal } from './format'

interface Props {
  /** null = neuer Kurs */
  course: Course | null
  onClose: () => void
  onSaved: (course: CourseDetail, created: boolean) => void
  onDeleted?: (name: string) => void
}

const STATUS: { value: CourseStatus; label: string }[] = [
  { value: 'active', label: 'Aktiv' },
  { value: 'completed', label: 'Abgeschlossen' },
  { value: 'archived', label: 'Archiviert' },
]

export function CourseDialog({ course, onClose, onSaved, onDeleted }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [f, setF] = useState(() => ({
    name: course?.name ?? '',
    short_name: course?.short_name ?? '',
    lecturer: course?.lecturer ?? '',
    kind: course?.kind ?? '',
    color: course?.color ?? COURSE_COLORS[0],
    semester: course?.semester ?? currentSemester(),
    ects: course?.ects != null ? fmtNumber(course.ects, course.ects % 1 ? 1 : 0) : '',
    exam: toLocalInput(course?.exam_at ?? null, false),
    exam_location: course?.exam_location ?? '',
    target_grade: course?.target_grade != null ? fmtNumber(course.target_grade) : '',
    status: course?.status ?? ('active' as CourseStatus),
    grade: course?.grade != null ? fmtNumber(course.grade) : '',
  }))
  const [topics, setTopics] = useState<string[]>([])
  const [topicDraft, setTopicDraft] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)

  const create = useCreateCourse()
  const update = useUpdateCourse()
  const del = useDeleteCourse()
  const pending = create.isPending || update.isPending || del.isPending

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    // showModal() setzt den Fokus auf das erste Bedienelement (Schließen) – daher selbst ins Titelfeld
    document.getElementById('c-name')?.focus()
    return () => dialog?.close()
  }, [])

  const set = <K extends keyof typeof f>(key: K, value: (typeof f)[K]) => {
    setF((x) => ({ ...x, [key]: value }))
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e))
  }

  const addTopic = () => {
    const t = topicDraft.trim()
    if (t && !topics.includes(t)) setTopics((ts) => [...ts, t])
    setTopicDraft('')
  }
  const onTopicKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      addTopic()
    } else if (e.key === 'Backspace' && !topicDraft && topics.length) {
      setTopics((ts) => ts.slice(0, -1))
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!f.name.trim()) next.name = 'Bitte einen Namen eingeben'
    const ects = parseDecimal(f.ects)
    if (Number.isNaN(ects) || (ects !== null && ects > 60)) next.ects = 'Zahl zwischen 0 und 60'
    const target = parseDecimal(f.target_grade)
    if (Number.isNaN(target) || (target !== null && (target < 1 || target > 5))) next.target_grade = 'Note zwischen 1,0 und 5,0'
    const grade = parseDecimal(f.grade)
    if (Number.isNaN(grade) || (grade !== null && (grade < 1 || grade > 5))) next.grade = 'Note zwischen 1,0 und 5,0'
    setErrors(next)
    if (Object.values(next).some(Boolean)) return

    const input: CourseInput = {
      name: f.name.trim(),
      short_name: f.short_name.trim() || null,
      lecturer: f.lecturer.trim() || null,
      kind: f.kind.trim() || null,
      color: f.color,
      semester: f.semester.trim() || null,
      ects,
      exam_at: fromLocalInput(f.exam, false),
      exam_location: f.exam_location.trim() || null,
      target_grade: target,
    }
    const onError = (err: Error) =>
      setErrors(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { _: err.message })

    if (course) {
      update.mutate(
        { id: course.id, changes: { ...input, status: f.status, grade: f.status === 'completed' ? grade : course.grade } },
        { onSuccess: (c) => onSaved(c, false), onError },
      )
    } else {
      const pendingTopic = topicDraft.trim()
      create.mutate(
        { ...input, topics: pendingTopic && !topics.includes(pendingTopic) ? [...topics, pendingTopic] : topics },
        { onSuccess: (c) => onSaved(c, true), onError },
      )
    }
  }

  const remove = () => {
    if (!course) return
    if (!confirmDelete) return setConfirmDelete(true)
    del.mutate(course.id, { onSuccess: () => onDeleted?.(course.name) })
  }

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="course-dialog-title"
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <form onSubmit={submit} noValidate>
        <div className="mh">
          <b id="course-dialog-title">{course ? 'Kurs bearbeiten' : 'Neuer Kurs'}</b>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>

        <div className="mbody">
          <div className={`fl${errors.name ? ' err' : ''}`}>
            <label htmlFor="c-name" className="sr-only">Name des Kurses</label>
            <input id="c-name" className="inp-title" placeholder="Name des Kurses" autoFocus autoComplete="off"
              maxLength={120} value={f.name} aria-invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} />
            {errors.name && <span className="msg" role="alert"><Icon name="alert" />{errors.name}</span>}
          </div>
        </div>

        <div className="fgrid">
          <Text id="c-short" label="Kurzname" placeholder="z. B. Algorithmen" value={f.short_name} max={40} onChange={(v) => set('short_name', v)} />
          <Text id="c-lecturer" label="Lehrende/r" placeholder="z. B. Prof. Huber" value={f.lecturer} max={120} onChange={(v) => set('lecturer', v)} />
          <Text id="c-kind" label="Art" placeholder="z. B. VO + UE" value={f.kind} max={40} onChange={(v) => set('kind', v)} />
          <Text id="c-sem" label="Semester" placeholder="z. B. WS 26/27" value={f.semester} max={20} onChange={(v) => set('semester', v)} />

          <div className="fl span2">
            <span className="lbl" id="c-color">Farbe</span>
            <div className="swatches" role="radiogroup" aria-labelledby="c-color">
              {COURSE_COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={COLOR_NAME[c]} title={COLOR_NAME[c]}
                  style={{ background: courseColor(c) }} onClick={() => set('color', c)} />
              ))}
            </div>
          </div>

          <Text id="c-ects" label="ECTS" placeholder="z. B. 6" value={f.ects} inputMode="decimal" error={errors.ects} onChange={(v) => set('ects', v)} />
          <Text id="c-target" label="Ziel-Note" placeholder="z. B. 2,0" value={f.target_grade} inputMode="decimal" error={errors.target_grade} onChange={(v) => set('target_grade', v)} />

          <div className="fl">
            <label htmlFor="c-exam">Prüfung</label>
            <div className="box"><Icon name="cal" />
              <input id="c-exam" type="datetime-local" value={f.exam} onChange={(e) => set('exam', e.target.value)} />
            </div>
          </div>
          <Text id="c-room" label="Prüfungsort" placeholder="z. B. HS 1" value={f.exam_location} max={120} onChange={(v) => set('exam_location', v)} />

          {course && (
            <>
              <div className="fl span2">
                <span className="lbl" id="c-status">Status</span>
                <div className="seg full" role="group" aria-labelledby="c-status">
                  {STATUS.map((s) => (
                    <button key={s.value} type="button" aria-pressed={f.status === s.value} onClick={() => set('status', s.value)}>{s.label}</button>
                  ))}
                </div>
              </div>
              {f.status === 'completed' && (
                <Text id="c-grade" label="Note" placeholder="z. B. 1,7" value={f.grade} inputMode="decimal" error={errors.grade} onChange={(v) => set('grade', v)} />
              )}
            </>
          )}

          {!course && (
            <div className="fl span2">
              <label htmlFor="c-topic">Themen</label>
              <div className="chip-input" onClick={() => document.getElementById('c-topic')?.focus()}>
                {topics.map((t) => (
                  <span key={t} className="chip">
                    {t}
                    <button type="button" aria-label={`„${t}“ entfernen`} onClick={() => setTopics((ts) => ts.filter((x) => x !== t))}><Icon name="x" size={13} /></button>
                  </span>
                ))}
                <input id="c-topic" placeholder={topics.length ? 'Weiteres Thema …' : 'Thema eingeben, Enter'} value={topicDraft}
                  maxLength={200} onChange={(e) => setTopicDraft(e.target.value)} onKeyDown={onTopicKey} onBlur={addTopic} />
              </div>
            </div>
          )}
        </div>

        {errors._ && <div className="banner-note" style={{ margin: '0 24px 16px' }} role="alert"><Icon name="alert" />{errors._}</div>}

        <div className="mf">
          {course ? (
            <button type="button" className={`btn ${confirmDelete ? 'btn-danger' : 'btn-ghost'} hint`} onClick={remove}
              onBlur={() => setConfirmDelete(false)} disabled={pending}>
              <Icon name="trash" />{confirmDelete ? 'Wirklich löschen?' : 'Löschen'}
            </button>
          ) : (
            <span className="meta hint">Aufgaben und Notizen bleiben beim Löschen erhalten</span>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? 'Speichert …' : course ? 'Änderungen sichern' : 'Kurs anlegen'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function Text({
  id, label, value, onChange, placeholder, max, error, inputMode,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  max?: number
  error?: string
  inputMode?: 'decimal'
}) {
  return (
    <div className={`fl${error ? ' err' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="box">
        <input id={id} value={value} placeholder={placeholder} maxLength={max} inputMode={inputMode} autoComplete="off"
          aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} />
      </div>
      {error && <span className="msg" role="alert"><Icon name="alert" />{error}</span>}
    </div>
  )
}
