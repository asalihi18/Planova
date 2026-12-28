import { type FormEvent, useEffect, useRef, useState } from 'react'

import { ApiError } from '../../api/client'
import { useCourses } from '../../api/courses'
import { type Habit, type HabitInput, useDeleteHabit, useSaveHabit } from '../../api/habits'
import { Icon } from '../../components/Icon'
import { WEEKDAYS } from '../calendar/model'
import { WEEKDAY_LONG } from './format'

interface Props {
  /** null = neue Routine */
  habit: Habit | null
  onClose: () => void
  onDone: (message: string) => void
}

export function HabitDialog({ habit, onClose, onDone }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const { data: courses } = useCourses()
  const [f, setF] = useState(() => ({
    title: habit?.title ?? '',
    description: habit?.description ?? '',
    frequency: habit?.frequency ?? ('daily' as const),
    target: habit?.frequency === 'weekly' ? habit.target_per_week : 3,
    days: habit?.preferred_days ?? [],
    time: habit?.remind_at?.slice(0, 5) ?? '',
    course_id: habit?.course_id ?? '',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const save = useSaveHabit()
  const del = useDeleteHabit()
  const pending = save.isPending || del.isPending

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    document.getElementById('h-title')?.focus()
    return () => dialog?.close()
  }, [])

  const set = <K extends keyof typeof f>(key: K, value: (typeof f)[K]) => {
    setF((x) => ({ ...x, [key]: value }))
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e))
  }
  const toggleDay = (d: number) =>
    set('days', f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort())

  const onError = (err: Error) =>
    setErrors(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { _: err.message })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!f.title.trim()) return setErrors({ title: 'Bitte einen Namen eingeben' })
    const weekly = f.frequency === 'weekly'
    const input: HabitInput = {
      title: f.title.trim(),
      description: f.description.trim() || null,
      frequency: f.frequency,
      target_per_week: weekly ? f.target : 7,
      preferred_days: weekly && f.days.length ? f.days : null,
      remind_at: f.time || null,
      course_id: f.course_id || null,
    }
    save.mutate(
      { id: habit?.id, input },
      { onSuccess: () => onDone(habit ? 'Änderungen gesichert' : `„${input.title}“ angelegt`), onError },
    )
  }

  const archive = () =>
    habit && save.mutate(
      { id: habit.id, input: { archived: !habit.archived } },
      { onSuccess: () => onDone(habit.archived ? `„${habit.title}“ ist wieder aktiv` : `„${habit.title}“ archiviert`), onError },
    )

  const remove = () => {
    if (!habit) return
    if (!confirmDelete) return setConfirmDelete(true)
    del.mutate(habit.id, { onSuccess: () => onDone(`„${habit.title}“ gelöscht`), onError })
  }

  const general = Object.entries(errors).find(([k, v]) => v && !['title'].includes(k))?.[1]

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="habit-dialog-title"
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <form onSubmit={submit} noValidate>
        <div className="mh">
          <b id="habit-dialog-title">{habit ? 'Routine bearbeiten' : 'Neue Routine'}</b>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>

        <div className="mbody">
          <div className={`fl${errors.title ? ' err' : ''}`}>
            <label htmlFor="h-title" className="sr-only">Name der Routine</label>
            <input id="h-title" className="inp-title" placeholder="z. B. Vokabeln lernen" autoComplete="off"
              maxLength={120} value={f.title} aria-invalid={!!errors.title} onChange={(e) => set('title', e.target.value)} />
            {errors.title && <span className="msg" role="alert"><Icon name="alert" />{errors.title}</span>}
          </div>
          <label htmlFor="h-desc" className="sr-only">Umfang</label>
          <input id="h-desc" className="inp-sub" placeholder="Umfang, z. B. 15 Minuten" autoComplete="off"
            maxLength={200} value={f.description} onChange={(e) => set('description', e.target.value)} />
        </div>

        <div className="fgrid">
          <div className="fl span2">
            <span className="lbl" id="h-freq">Ziel</span>
            <div className="seg full" role="group" aria-labelledby="h-freq">
              <button type="button" aria-pressed={f.frequency === 'daily'} onClick={() => set('frequency', 'daily')}>Täglich</button>
              <button type="button" aria-pressed={f.frequency === 'weekly'} onClick={() => set('frequency', 'weekly')}>Wöchentlich</button>
            </div>
          </div>

          {f.frequency === 'weekly' && (
            <>
              <div className="fl span2">
                <span className="lbl" id="h-target">Häufigkeit</span>
                <div className="box stepper" role="group" aria-labelledby="h-target">
                  <button type="button" aria-label="Seltener" disabled={f.target <= 1} onClick={() => set('target', f.target - 1)}>−</button>
                  <output className="num">{f.target}</output>
                  <button type="button" aria-label="Öfter" disabled={f.target >= 7} onClick={() => set('target', f.target + 1)}>+</button>
                  <span className="meta">× pro Woche</span>
                </div>
              </div>
              <div className="fl span2">
                <span className="lbl" id="h-days">Bevorzugte Tage</span>
                <div className="day-pick" role="group" aria-labelledby="h-days">
                  {WEEKDAYS.map((d, i) => (
                    <button key={d} type="button" aria-pressed={f.days.includes(i + 1)} aria-label={WEEKDAY_LONG[i]}
                      onClick={() => toggleDay(i + 1)}>{d}</button>
                  ))}
                </div>
                <span className="meta">An diesen Tagen steht die Routine auf „Heute“. Ohne Auswahl erst, wenn es knapp wird.</span>
              </div>
            </>
          )}

          <div className="fl">
            <label htmlFor="h-time">Uhrzeit</label>
            <div className="box"><Icon name="clock" />
              <input id="h-time" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} />
            </div>
          </div>
          <div className="fl">
            <label htmlFor="h-course">Kurs</label>
            <div className="box"><Icon name="cap" />
              <select id="h-course" value={f.course_id} onChange={(e) => set('course_id', e.target.value)}>
                <option value="">Keiner</option>
                {courses?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <Icon name="chev-d" size={16} />
            </div>
          </div>
        </div>

        {general && <div className="banner-note" style={{ margin: '0 24px 16px' }} role="alert"><Icon name="alert" />{general}</div>}
        {confirmDelete && (
          <div className="banner-note" style={{ margin: '0 24px 16px' }} role="alert">
            <Icon name="alert" /><span>Löschen entfernt auch alle Haken dieser Routine, deine Streak kann dadurch kürzer werden. Archivieren behält sie.</span>
          </div>
        )}

        <div className="mf">
          {habit && (
            <div className="hint hab-acts">
              <button type="button" className={`btn ${confirmDelete ? 'btn-danger' : 'btn-ghost'}`} onClick={remove} disabled={pending}>
                <Icon name="trash" />{confirmDelete ? 'Endgültig löschen' : 'Löschen'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={archive} disabled={pending}>
                <Icon name={habit.archived ? 'reset' : 'archive'} />{habit.archived ? 'Zurückholen' : 'Archivieren'}
              </button>
            </div>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {save.isPending ? 'Speichert …' : habit ? 'Sichern' : 'Routine anlegen'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
