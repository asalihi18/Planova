import { type FormEvent, useEffect, useRef, useState } from 'react'

import { ApiError } from '../../api/client'
import { useCourses } from '../../api/courses'
import { useCreateTask, useUpdateTask } from '../../api/queries'
import type { Priority, Task, TaskInput } from '../../api/types'
import { Icon } from '../../components/Icon'
import { fromLocalInput, toLocalInput } from '../../lib/dates'
import { courseColor, PRIORITY_LABEL, RECURRENCE_OPTIONS, REMINDER_OPTIONS } from '../../lib/labels'

interface Props {
  /** null = neue Aufgabe */
  task: Task | null
  /** Vorbelegung für neue Aufgaben, z. B. aktueller Kurs-Filter */
  defaults?: { course_id?: string | null }
  onClose: () => void
  onSaved: (task: Task, created: boolean) => void
}

interface FormState {
  title: string
  description: string
  course_id: string
  due: string
  all_day: boolean
  effort: string
  remind: string
  priority: Priority
  recurrence: string
}

function initial(task: Task | null, defaults: Props['defaults']): FormState {
  return {
    title: task?.title ?? '',
    description: task?.description ?? '',
    course_id: task?.course_id ?? defaults?.course_id ?? '',
    due: toLocalInput(task?.due_at ?? null, task?.due_all_day ?? false),
    all_day: task?.due_all_day ?? false,
    effort: task?.effort_minutes?.toString() ?? '',
    remind: task?.remind_minutes_before?.toString() ?? '',
    priority: task?.priority ?? 'mid',
    recurrence: task?.recurrence_rule ?? '',
  }
}

export function TaskDialog({ task, defaults, onClose, onSaved }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState(() => initial(task, defaults))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const { data: courses = [] } = useCourses()
  const create = useCreateTask()
  const update = useUpdateTask()
  const pending = create.isPending || update.isPending

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    // showModal() setzt den Fokus auf das erste Bedienelement (Schließen) – daher selbst ins Titelfeld
    document.getElementById('f-title')?.focus()
    return () => dialog?.close()
  }, [])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e))
  }

  const toggleAllDay = (allDay: boolean) => {
    // Datum behalten, Uhrzeit ergänzen bzw. weglassen
    const date = form.due.slice(0, 10)
    setForm((f) => ({ ...f, all_day: allDay, due: date ? (allDay ? date : `${date}T18:00`) : '' }))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const title = form.title.trim()
    if (!title) {
      setErrors({ title: 'Bitte einen Titel eingeben' })
      return
    }
    const effort = form.effort ? Number(form.effort) : null
    if (effort !== null && (!Number.isInteger(effort) || effort < 0)) {
      setErrors({ effort: 'Ganze Minuten, z. B. 90' })
      return
    }
    const due_at = fromLocalInput(form.due, form.all_day)
    const input: TaskInput = {
      title,
      description: form.description.trim() || null,
      course_id: form.course_id || null,
      due_at,
      due_all_day: due_at ? form.all_day : false,
      effort_minutes: effort,
      remind_minutes_before: form.remind ? Number(form.remind) : null,
      priority: form.priority,
      recurrence_rule: form.recurrence || null,
    }
    const handlers = {
      onError: (err: Error) =>
        setErrors(err instanceof ApiError && Object.keys(err.fields).length ? mapFields(err.fields) : { _: err.message }),
    }
    if (task) update.mutate({ id: task.id, changes: input }, { ...handlers, onSuccess: (t) => onSaved(t, false) })
    else create.mutate(input, { ...handlers, onSuccess: (t) => onSaved(t, true) })
  }

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="dialog-title"
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <form onSubmit={submit} noValidate>
        <div className="mh">
          <b id="dialog-title">{task ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}</b>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen">
            <Icon name="x" />
          </button>
        </div>

        <div className="mbody">
          <div className={`fl${errors.title ? ' err' : ''}`}>
            <label htmlFor="f-title" className="sr-only">Titel</label>
            <input
              id="f-title"
              className="inp-title"
              placeholder="Was ist zu tun?"
              value={form.title}
              maxLength={200}
              autoFocus
              autoComplete="off"
              aria-invalid={!!errors.title}
              aria-describedby={errors.title ? 'f-title-err' : undefined}
              onChange={(e) => set('title', e.target.value)}
            />
            {errors.title && <FieldError id="f-title-err" text={errors.title} />}
          </div>
          <label htmlFor="f-desc" className="sr-only">Beschreibung</label>
          <textarea
            id="f-desc"
            className="inp-sub"
            placeholder="Beschreibung hinzufügen …"
            rows={2}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.currentTarget.form?.requestSubmit()}
          />
        </div>

        <div className="fgrid">
          <div className="fl">
            <label htmlFor="f-course">Kurs</label>
            <div className="box">
              <i className="dot" style={{ background: form.course_id ? courseColor(courses.find((c) => c.id === form.course_id)?.color) : 'var(--track)' }} />
              <select id="f-course" value={form.course_id} onChange={(e) => set('course_id', e.target.value)}>
                <option value="">Kein Kurs</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <Icon name="chev-d" />
            </div>
          </div>

          <div className={`fl${errors.due_at ? ' err' : ''}`}>
            <label htmlFor="f-due">Fällig</label>
            <div className="box">
              <Icon name="cal" />
              <input
                id="f-due"
                type={form.all_day ? 'date' : 'datetime-local'}
                value={form.due}
                onChange={(e) => set('due', e.target.value)}
              />
            </div>
            <label className="check-line">
              <input type="checkbox" checked={form.all_day} onChange={(e) => toggleAllDay(e.target.checked)} />
              Ganztägig
            </label>
            {errors.due_at && <FieldError text={errors.due_at} />}
          </div>

          <div className={`fl${errors.effort ? ' err' : ''}`}>
            <label htmlFor="f-effort">Aufwand</label>
            <div className="box">
              <Icon name="clock" />
              <input
                id="f-effort"
                type="number"
                inputMode="numeric"
                min={0}
                step={5}
                placeholder="Minuten"
                value={form.effort}
                onChange={(e) => set('effort', e.target.value)}
              />
              {form.effort && <span className="meta">Min</span>}
            </div>
            {errors.effort && <FieldError text={errors.effort} />}
          </div>

          <div className="fl">
            <label htmlFor="f-remind">Erinnerung</label>
            <div className="box">
              <Icon name="bell" />
              <select id="f-remind" value={form.remind} onChange={(e) => set('remind', e.target.value)}>
                {REMINDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <Icon name="chev-d" />
            </div>
          </div>

          <div className="fl">
            <span className="lbl" id="f-prio">Priorität</span>
            <div className="seg full prio" role="group" aria-labelledby="f-prio">
              {(['high', 'mid', 'low'] as const).map((p) => (
                <button key={p} type="button" data-v={p} aria-pressed={form.priority === p} onClick={() => set('priority', p)}>
                  {PRIORITY_LABEL[p]}
                </button>
              ))}
            </div>
          </div>

          <div className="fl">
            <label htmlFor="f-rec">Wiederholen</label>
            <div className="box">
              <Icon name="repeat" />
              <select id="f-rec" value={form.recurrence} onChange={(e) => set('recurrence', e.target.value)}>
                {RECURRENCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                {form.recurrence && !RECURRENCE_OPTIONS.some((o) => o.value === form.recurrence) && (
                  <option value={form.recurrence}>Benutzerdefiniert</option>
                )}
              </select>
              <Icon name="chev-d" />
            </div>
            {form.recurrence && !form.due && <span className="meta">Braucht ein Fälligkeitsdatum</span>}
          </div>
        </div>

        {errors._ && <div className="banner-note" style={{ margin: '0 24px 16px' }} role="alert"><Icon name="alert" />{errors._}</div>}

        <div className="mf">
          <span className="meta hint">⏎ Sichern · Esc Abbrechen</span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? 'Speichert …' : task ? 'Änderungen sichern' : 'Aufgabe sichern'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function FieldError({ text, id }: { text: string; id?: string }) {
  return (
    <span className="msg" id={id} role="alert">
      <Icon name="alert" />
      {text}
    </span>
  )
}

/** Feldnamen der API auf die Formularfelder abbilden. */
function mapFields(fields: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = { effort_minutes: 'effort', recurrence_rule: 'recurrence' }
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(fields)) out[map[k] ?? k] = v
  if (!['title', 'due_at', 'effort'].some((k) => k in out)) out._ = Object.values(fields)[0]
  return out
}
