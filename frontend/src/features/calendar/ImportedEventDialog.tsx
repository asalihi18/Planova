import { type FormEvent, useEffect, useRef, useState } from 'react'

import { type CalEvent, useSaveEvent } from '../../api/calendar'
import { useCourses } from '../../api/courses'
import type { Source } from '../../api/sources'
import { Icon } from '../../components/Icon'
import { addDays, dueLong, isSameDay, fmtTime } from '../../lib/dates'
import { REMINDER_OPTIONS } from '../../lib/labels'

interface Props {
  event: CalEvent
  source: Source | undefined
  onClose: () => void
  onDone: (message: string) => void
}

function timeLabel(e: CalEvent): string {
  const from = dueLong(e.starts_at, e.all_day)
  if (!e.ends_at || e.ends_at === e.starts_at) return from
  const end = new Date(e.ends_at)
  if (!e.all_day && isSameDay(new Date(e.starts_at), end)) return `${from} bis ${fmtTime(end)}`
  return `${from} bis ${dueLong(e.ends_at, e.all_day, addDays(end, -9))}`        // hier kein „Morgen“
}

/** Termin aus einem importierten Kalender: Zeit und Ort sind fest, Kurs und Erinnerung wählbar */
export function ImportedEventDialog({ event, source, onClose, onDone }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const { data: courses = [] } = useCourses('all')
  const save = useSaveEvent()
  const [course, setCourse] = useState(event.course_id ?? '')
  const [remind, setRemind] = useState(event.remind_minutes_before?.toString() ?? '')

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(
      { id: event.id, input: { course_id: course || null, remind_minutes_before: remind ? Number(remind) : null } },
      { onSuccess: () => onDone('Termin gespeichert') },
    )
  }
  const text = (save.error as { fields?: Record<string, string> } | null)?.fields

  return (
    <dialog ref={ref} className="modal set-dialog" aria-labelledby="imp-h"
      onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit}>
        <div className="mh">
          <b id="imp-h">{event.title}</b>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>
        <div className="mbody">
          {save.isError && <div className="banner-note" role="alert"><Icon name="alert" />{Object.values(text ?? {})[0] ?? save.error.message}</div>}
          <ul className="imp-facts">
            <li><Icon name="clock" />{timeLabel(event)}</li>
            {event.location && <li><Icon name="pin" />{event.location}</li>}
            <li><Icon name="link" />Aus {source ? `„${source.name}“` : 'einem importierten Kalender'}</li>
          </ul>
          {event.description && <p className="imp-desc">{event.description}</p>}
          <div className="imp-own">
            <div className="fl">
              <label htmlFor="imp-course">Kurs</label>
              <div className="box"><Icon name="cap" />
                <select id="imp-course" value={course} onChange={(e) => setCourse(e.target.value)}>
                  <option value="">Kein Kurs</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <Icon name="chev-d" />
              </div>
            </div>
            <div className="fl">
              <label htmlFor="imp-remind">Erinnerung</label>
              <div className="box"><Icon name="bell" />
                <select id="imp-remind" value={remind} onChange={(e) => setRemind(e.target.value)}>
                  {REMINDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <Icon name="chev-d" />
              </div>
            </div>
          </div>
          <p className="meta">Kurs und Erinnerung gelten für alle Termine mit diesem Titel. Zeit und Ort ändern sich automatisch mit dem Kalender.</p>
        </div>
        <div className="mf">
          <span className="hint" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Speichert …' : 'Speichern'}</button>
        </div>
      </form>
    </dialog>
  )
}
