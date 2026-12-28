import { type FormEvent, useEffect, useRef, useState } from 'react'

import {
  type BlockStatus,
  type CalEvent,
  type EventCategory,
  type StudyBlock,
  useDeleteBlock,
  useDeleteEvent,
  useSaveBlock,
  useSaveEvent,
} from '../../api/calendar'
import { ApiError } from '../../api/client'
import { useCourse, useCourses } from '../../api/courses'
import { Icon } from '../../components/Icon'
import { startOfDay } from '../../lib/dates'
import { courseColor, REMINDER_OPTIONS } from '../../lib/labels'
import { useStartFocus } from '../focus/useFocus'
import {
  buildRule,
  CATEGORY_LABEL,
  combine,
  dayKey,
  pad,
  parseRule,
  REPEAT_OPTIONS,
  type Repeat,
  timeKey,
} from './model'

export type DialogTarget =
  | { mode: 'create'; kind: 'event' | 'block'; start: Date; allDay: boolean }
  | { mode: 'edit'; kind: 'event'; event: CalEvent }
  | { mode: 'edit'; kind: 'block'; block: StudyBlock }

interface Props {
  target: DialogTarget
  onClose: () => void
  onDone: (message: string) => void
}

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}
const fromMin = (n: number) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`

const BLOCK_STATUS: { value: BlockStatus; label: string }[] = [
  { value: 'planned', label: 'Geplant' },
  { value: 'done', label: 'Erledigt' },
  { value: 'skipped', label: 'Ausgelassen' },
]

function initialForm(t: DialogTarget) {
  const plus = (d: Date, min: number) => new Date(d.getTime() + min * 60_000)
  if (t.mode === 'create') {
    return {
      kind: t.kind,
      title: '',
      category: 'appointment' as EventCategory,
      allDay: t.allDay,
      date: dayKey(t.start),
      endDate: '',
      startTime: timeKey(t.start),
      endTime: timeKey(plus(t.start, t.kind === 'block' ? 90 : 60)),
      repeat: 'none' as Repeat,
      until: '',
      courseId: '',
      topicId: '',
      location: '',
      description: '',
      remind: '',
      status: 'planned' as BlockStatus,
    }
  }
  if (t.kind === 'event') {
    const e = t.event
    // Bei Serien den Beginn der Serie bearbeiten; die Dauer kommt vom Vorkommen
    const start = new Date(e.series_starts_at)
    const duration = e.ends_at ? new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime() : 60 * 60_000
    const end = new Date(start.getTime() + duration)
    const rule = parseRule(e.recurrence_rule)
    return {
      kind: 'event' as const,
      title: e.title,
      category: e.category,
      allDay: e.all_day,
      date: dayKey(start),
      endDate: e.all_day && e.ends_at && dayKey(end) !== dayKey(start) ? dayKey(end) : '',
      startTime: timeKey(start),
      endTime: timeKey(end),
      repeat: rule.repeat,
      until: rule.until,
      courseId: e.course_id ?? '',
      topicId: '',
      location: e.location ?? '',
      description: e.description ?? '',
      remind: e.remind_minutes_before?.toString() ?? '',
      status: 'planned' as BlockStatus,
    }
  }
  const b = t.block
  const start = new Date(b.starts_at)
  return {
    kind: 'block' as const,
    title: b.title,
    category: 'appointment' as EventCategory,
    allDay: false,
    date: dayKey(start),
    endDate: '',
    startTime: timeKey(start),
    endTime: timeKey(new Date(b.ends_at)),
    repeat: 'none' as Repeat,
    until: '',
    courseId: b.course_id ?? '',
    topicId: b.topic_id ?? '',
    location: '',
    description: '',
    remind: '',
    status: b.status,
  }
}

export function EventDialog({ target, onClose, onDone }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [f, setF] = useState(() => initialForm(target))
  const [titleTouched, setTitleTouched] = useState(target.mode === 'edit')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)

  const { data: courses = [] } = useCourses()
  const course = useCourse(f.kind === 'block' && f.courseId ? f.courseId : undefined)
  const topics = course.data?.topics ?? []

  const startFocus = useStartFocus()
  const saveEvent = useSaveEvent()
  const saveBlock = useSaveBlock()
  const delEvent = useDeleteEvent()
  const delBlock = useDeleteBlock()
  const pending = saveEvent.isPending || saveBlock.isPending || delEvent.isPending || delBlock.isPending

  const editing = target.mode === 'edit'
  const isSeries = target.mode === 'edit' && target.kind === 'event' && !!target.event.recurrence_rule
  const originalRule = target.mode === 'edit' && target.kind === 'event' ? target.event.recurrence_rule : null

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    document.getElementById('ev-title')?.focus()
    return () => dialog?.close()
  }, [])

  const set = <K extends keyof typeof f>(key: K, value: (typeof f)[K]) => {
    setF((x) => ({ ...x, [key]: value }))
    setErrors((e) => (e[key] || e._ ? { ...e, [key]: '', _: '' } : e))
  }

  /** Lernblock: Titel aus Kurs und Thema vorschlagen, solange er nicht selbst geändert wurde */
  const suggestTitle = (courseId: string, topicId: string) => {
    if (titleTouched) return
    const c = courses.find((x) => x.id === courseId)
    const t = topics.find((x) => x.id === topicId)
    set('title', t ? t.title : c ? `Lernblock ${c.short_name || c.name}` : '')
  }

  const onError = (err: Error) => {
    if (err instanceof ApiError && Object.keys(err.fields).length) {
      const fields = { ...err.fields }
      if (fields.starts_at || fields.ends_at) fields.endTime = fields.ends_at || fields.starts_at
      setErrors(fields)
    } else setErrors({ _: err.message })
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!f.title.trim() && f.kind === 'event') next.title = 'Bitte einen Titel eingeben'
    if (!f.date) next.date = 'Bitte ein Datum wählen'
    const timed = f.kind === 'block' || !f.allDay
    if (f.date && timed && (!f.startTime || !f.endTime)) next.endTime = 'Bitte Beginn und Ende angeben'
    else if (f.date && timed && f.endTime <= f.startTime) next.endTime = 'Ende muss nach dem Beginn liegen'
    if (f.date && !timed && f.endDate && f.endDate < f.date) next.endDate = 'Liegt vor dem ersten Tag'
    if (f.repeat !== 'none' && f.until && f.until < f.date) next.until = 'Liegt vor dem Beginn'
    setErrors(next)
    if (Object.values(next).some(Boolean)) return

    if (f.kind === 'event') {
      const start = f.allDay ? startOfDay(combine(f.date, '00:00')) : combine(f.date, f.startTime)
      const end = f.allDay ? (f.endDate && f.endDate > f.date ? combine(f.endDate, '00:00') : null) : combine(f.date, f.endTime)
      saveEvent.mutate(
        {
          id: editing && target.kind === 'event' ? target.event.id : undefined,
          input: {
            title: f.title.trim(),
            category: f.category,
            all_day: f.allDay,
            starts_at: start.toISOString(),
            ends_at: end ? end.toISOString() : null,
            course_id: f.courseId || null,
            location: f.location.trim() || null,
            description: f.description.trim() || null,
            recurrence_rule: buildRule(f.repeat, f.until, originalRule),
            remind_minutes_before: f.remind ? Number(f.remind) : null,
          },
        },
        { onSuccess: () => onDone(editing ? 'Termin gespeichert' : 'Termin eingetragen'), onError },
      )
    } else {
      const c = courses.find((x) => x.id === f.courseId)
      saveBlock.mutate(
        {
          id: editing && target.kind === 'block' ? target.block.id : undefined,
          input: {
            title: f.title.trim() || (c ? `Lernblock ${c.short_name || c.name}` : 'Lernblock'),
            course_id: f.courseId || null,
            topic_id: f.topicId || null,
            starts_at: combine(f.date, f.startTime).toISOString(),
            ends_at: combine(f.date, f.endTime).toISOString(),
            ...(editing ? { status: f.status } : {}),
          },
        },
        { onSuccess: () => onDone(editing ? 'Lernblock gespeichert' : 'Lernblock geplant'), onError },
      )
    }
  }

  const remove = () => {
    if (target.mode !== 'edit') return
    if (!confirmDelete) return setConfirmDelete(true)
    if (target.kind === 'event') {
      delEvent.mutate(target.event.id, { onSuccess: () => onDone(isSeries ? 'Serie gelöscht' : 'Termin gelöscht'), onError })
    } else {
      delBlock.mutate(target.block.id, { onSuccess: () => onDone('Lernblock gelöscht'), onError })
    }
  }

  const heading = editing ? (f.kind === 'event' ? 'Termin bearbeiten' : 'Lernblock bearbeiten') : 'Neuer Eintrag'
  const selectedCourse = courses.find((c) => c.id === f.courseId)

  return (
    <dialog ref={ref} className="modal" aria-labelledby="ev-dialog-title"
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === ref.current && onClose()}>
      <form onSubmit={submit} noValidate>
        <div className="mh">
          <b id="ev-dialog-title">{heading}</b>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>

        <div className="mbody">
          {!editing && (
            <div className="seg full kind-seg" role="group" aria-label="Art des Eintrags">
              <button type="button" aria-pressed={f.kind === 'event'} onClick={() => set('kind', 'event')}>
                <Icon name="cal" />Termin
              </button>
              <button type="button" aria-pressed={f.kind === 'block'} onClick={() => {
                set('kind', 'block')
                if (f.allDay) set('allDay', false)
              }}>
                <Icon name="learn" />Lernblock
              </button>
            </div>
          )}
          <div className={`fl${errors.title ? ' err' : ''}`}>
            <label htmlFor="ev-title" className="sr-only">Titel</label>
            <input id="ev-title" className="inp-title" autoComplete="off" maxLength={200}
              placeholder={f.kind === 'event' ? 'Titel, z. B. VO Datenbanksysteme' : 'Titel (optional, z. B. Thema)'}
              value={f.title} aria-invalid={!!errors.title}
              onChange={(e) => { setTitleTouched(true); set('title', e.target.value) }} />
            {errors.title && <span className="msg" role="alert"><Icon name="alert" />{errors.title}</span>}
          </div>
        </div>

        <div className="fgrid">
          {f.kind === 'event' && (
            <div className="fl span2">
              <span className="lbl" id="ev-cat">Art</span>
              <div className="seg full" role="group" aria-labelledby="ev-cat">
                {(Object.keys(CATEGORY_LABEL) as EventCategory[]).map((c) => (
                  <button key={c} type="button" aria-pressed={f.category === c} onClick={() => set('category', c)}>
                    {CATEGORY_LABEL[c]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={`fl${errors.date ? ' err' : ''}`}>
            <label htmlFor="ev-date">{f.kind === 'event' && f.allDay ? 'Von' : 'Datum'}</label>
            <div className="box"><Icon name="cal" />
              <input id="ev-date" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} />
            </div>
            {f.kind === 'event' && (
              <label className="check-line">
                <input type="checkbox" checked={f.allDay} onChange={(e) => set('allDay', e.target.checked)} />
                Ganztägig
              </label>
            )}
            {errors.date && <span className="msg" role="alert"><Icon name="alert" />{errors.date}</span>}
          </div>

          {f.kind === 'event' && f.allDay ? (
            <div className={`fl${errors.endDate ? ' err' : ''}`}>
              <label htmlFor="ev-enddate">Bis (optional)</label>
              <div className="box"><Icon name="cal" />
                <input id="ev-enddate" type="date" min={f.date} value={f.endDate} onChange={(e) => set('endDate', e.target.value)} />
              </div>
              {errors.endDate && <span className="msg" role="alert"><Icon name="alert" />{errors.endDate}</span>}
            </div>
          ) : (
            <div className={`fl${errors.endTime ? ' err' : ''}`}>
              <span className="lbl" id="ev-time">Uhrzeit</span>
              <div className="time-pair" role="group" aria-labelledby="ev-time">
                <div className="box"><Icon name="clock" />
                  <input aria-label="Beginn" type="time" value={f.startTime} onChange={(e) => {
                    // Dauer beibehalten, wenn der Beginn verschoben wird
                    const next = e.target.value
                    const duration = toMin(f.endTime) - toMin(f.startTime)
                    set('startTime', next)
                    if (next && duration > 0 && toMin(next) + duration < 1440) set('endTime', fromMin(toMin(next) + duration))
                  }} />
                </div>
                <span aria-hidden="true">–</span>
                <div className="box">
                  <input aria-label="Ende" type="time" value={f.endTime} onChange={(e) => set('endTime', e.target.value)} />
                </div>
              </div>
              {errors.endTime && <span className="msg" role="alert"><Icon name="alert" />{errors.endTime}</span>}
            </div>
          )}

          <div className="fl">
            <label htmlFor="ev-course">Kurs</label>
            <div className="box">
              <i className="dot" style={{ background: selectedCourse ? courseColor(selectedCourse.color) : 'var(--track)' }} />
              <select id="ev-course" value={f.courseId} onChange={(e) => {
                set('courseId', e.target.value)
                set('topicId', '')
                if (f.kind === 'block') suggestTitle(e.target.value, '')
              }}>
                <option value="">Kein Kurs</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <Icon name="chev-d" />
            </div>
          </div>

          {f.kind === 'event' ? (
            <div className="fl">
              <label htmlFor="ev-loc">Ort</label>
              <div className="box"><Icon name="pin" />
                <input id="ev-loc" placeholder="z. B. HS 3" maxLength={200} value={f.location} onChange={(e) => set('location', e.target.value)} />
              </div>
            </div>
          ) : (
            <div className="fl">
              <label htmlFor="ev-topic">Thema</label>
              <div className="box">
                <select id="ev-topic" value={f.topicId} disabled={!f.courseId || topics.length === 0}
                  onChange={(e) => { set('topicId', e.target.value); suggestTitle(f.courseId, e.target.value) }}>
                  <option value="">{!f.courseId ? 'Erst Kurs wählen' : topics.length ? 'Kein bestimmtes' : 'Kurs hat keine Themen'}</option>
                  {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
                <Icon name="chev-d" />
              </div>
            </div>
          )}

          {f.kind === 'event' && (
            <>
              <div className="fl">
                <label htmlFor="ev-repeat">Wiederholen</label>
                <div className="box"><Icon name="repeat" />
                  <select id="ev-repeat" value={f.repeat} onChange={(e) => set('repeat', e.target.value as Repeat)}>
                    {REPEAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    {f.repeat === 'custom' && <option value="custom">Eigene Regel (unverändert)</option>}
                  </select>
                  <Icon name="chev-d" />
                </div>
              </div>
              {f.repeat !== 'none' && f.repeat !== 'custom' ? (
                <div className={`fl${errors.until ? ' err' : ''}`}>
                  <label htmlFor="ev-until">Endet am (optional)</label>
                  <div className="box"><Icon name="cal" />
                    <input id="ev-until" type="date" min={f.date} value={f.until} onChange={(e) => set('until', e.target.value)} />
                  </div>
                  {errors.until && <span className="msg" role="alert"><Icon name="alert" />{errors.until}</span>}
                </div>
              ) : null}
              <div className="fl">
                <label htmlFor="ev-remind">Erinnerung</label>
                <div className="box"><Icon name="bell" />
                  <select id="ev-remind" value={f.remind} onChange={(e) => set('remind', e.target.value)}>
                    {REMINDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <Icon name="chev-d" />
                </div>
              </div>
              <div className="fl span2">
                <label htmlFor="ev-desc">Notiz</label>
                <textarea id="ev-desc" className="box-area" rows={2} maxLength={5000} placeholder="z. B. Unterlagen mitbringen"
                  value={f.description} onChange={(e) => set('description', e.target.value)} />
              </div>
            </>
          )}

          {target.mode === 'edit' && target.kind === 'block' && target.block.status === 'planned' && (
            <button type="button" className="btn btn-ghost span2" onClick={() => {
              const b = target.block
              startFocus(
                { courseId: b.course_id, topicId: b.topic_id, blockId: b.id, title: b.title },
                (new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime()) / 60_000,
              )
            }}>
              <Icon name="play" />Fokus starten
            </button>
          )}
          {f.kind === 'block' && editing && (
            <div className="fl span2">
              <span className="lbl" id="ev-status">Status</span>
              <div className="seg full" role="group" aria-labelledby="ev-status">
                {BLOCK_STATUS.map((s) => (
                  <button key={s.value} type="button" aria-pressed={f.status === s.value} onClick={() => set('status', s.value)}>{s.label}</button>
                ))}
              </div>
            </div>
          )}
        </div>

        {isSeries && <p className="series-note meta"><Icon name="repeat" size={15} />Änderungen gelten für alle Termine dieser Serie.</p>}
        {errors._ && <div className="banner-note" style={{ margin: '0 24px 16px' }} role="alert"><Icon name="alert" />{errors._}</div>}

        <div className="mf">
          {editing ? (
            <button type="button" className={`btn ${confirmDelete ? 'btn-danger' : 'btn-ghost'} hint`} onClick={remove}
              onBlur={() => setConfirmDelete(false)} disabled={pending}>
              <Icon name="trash" />{confirmDelete ? (isSeries ? 'Ganze Serie löschen?' : 'Wirklich löschen?') : 'Löschen'}
            </button>
          ) : <span className="hint" />}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? 'Speichert …' : editing ? 'Speichern' : f.kind === 'event' ? 'Termin eintragen' : 'Lernblock planen'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
