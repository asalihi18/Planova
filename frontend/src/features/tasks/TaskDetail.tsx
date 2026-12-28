import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'

import { useDeleteTask, useSubtaskActions, useTask } from '../../api/queries'
import type { Task, TaskColumn } from '../../api/types'
import { Icon } from '../../components/Icon'
import { columnOf, COLUMNS } from './board'
import { useStartFocus } from '../focus/useFocus'
import { dueLong, isOverdue } from '../../lib/dates'
import { courseColor, effortLabel, PRIORITY_LABEL, recurrenceLabel, reminderLabel } from '../../lib/labels'

interface Props {
  taskId: string
  onClose: () => void
  onEdit: (task: Task) => void
  onToggle: (task: Task) => void
  onMove: (task: Task, to: TaskColumn) => void
  onDeleted: (title: string) => void
}

export function TaskDetail({ taskId, onClose, onEdit, onToggle, onMove, onDeleted }: Props) {
  const { data: task, isError } = useTask(taskId)
  const del = useDeleteTask()
  const startFocus = useStartFocus()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => headingRef.current?.focus(), [taskId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      const el = document.activeElement
      if (el instanceof HTMLInputElement && el.value) return // erst Eingabe leeren lassen
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (isError) {
    return (
      <section className="detail" aria-label="Aufgabe">
        <div className="panel-h"><h2>Nicht gefunden</h2><CloseButton onClose={onClose} /></div>
        <p className="meta">Diese Aufgabe gibt es nicht mehr.</p>
      </section>
    )
  }
  if (!task) {
    return (
      <section className="detail" aria-busy="true" aria-label="Aufgabe wird geladen">
        <span className="skeleton" style={{ width: '40%', height: 12 }} />
        <span className="skeleton" style={{ width: '80%', height: 24 }} />
      </section>
    )
  }

  const effort = effortLabel(task.effort_minutes, task.tracked_minutes)
  const overdue = !task.done && isOverdue(task.due_at, task.due_all_day)

  const remove = () => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    del.mutate(task.id, { onSuccess: () => onDeleted(task.title) })
  }

  return (
    <section className="detail" aria-labelledby="detail-title">
      <div className="panel-h">
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow course-eyebrow">
            {task.course ? (
              <><i className="dot" style={{ background: courseColor(task.course.color) }} />{task.course.name}</>
            ) : (
              'Ohne Kurs'
            )}
          </div>
          <h2 id="detail-title" ref={headingRef} tabIndex={-1} className={task.done ? 'done' : undefined}>
            {task.title}
          </h2>
        </div>
        <CloseButton onClose={onClose} />
      </div>

      <div className="detail-acts">
        <button className={`btn ${task.done ? 'btn-ghost' : 'btn-primary'}`} style={{ flex: 1 }} onClick={() => onToggle(task)}>
          <Icon name={task.done ? 'reset' : 'check'} />
          {task.done ? 'Wieder öffnen' : 'Erledigt'}
        </button>
        {!task.done && (
          <button className="icon-btn" aria-label="Fokus starten" title="Fokus starten"
            onClick={() => startFocus({ courseId: task.course?.id ?? null, taskId: task.id, title: task.title })}>
            <Icon name="play" />
          </button>
        )}
        <button className="icon-btn" onClick={() => onEdit(task)} aria-label="Bearbeiten" title="Bearbeiten">
          <Icon name="edit" />
        </button>
        {confirmDelete ? (
          <button className="btn btn-danger" onClick={remove} disabled={del.isPending} onBlur={() => setConfirmDelete(false)} autoFocus>
            Löschen?
          </button>
        ) : (
          <button className="icon-btn danger" onClick={remove} aria-label="Löschen" title="Löschen">
            <Icon name="trash" />
          </button>
        )}
      </div>

      <dl className="kvg">
        <dt><label htmlFor="d-status">Status</label></dt>
        <dd>
          <span className="inline-select">
            <select id="d-status" value={columnOf(task)} onChange={(e) => onMove(task, e.target.value as TaskColumn)}>
              {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
            </select>
            <Icon name="chev-d" size={14} />
          </span>
        </dd>
        <dt>Fällig</dt>
        <dd className={overdue ? 'hot' : undefined}>{task.due_at ? dueLong(task.due_at, task.due_all_day) : <Muted>Kein Datum</Muted>}</dd>
        <dt>Priorität</dt>
        <dd><span className={`pill p-${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span></dd>
        <dt>Aufwand</dt>
        <dd>{effort ?? <Muted>—</Muted>}</dd>
        <dt>Erinnerung</dt>
        <dd>{task.due_at && task.remind_minutes_before !== -1 ? reminderLabel(task.remind_minutes_before) : <Muted>Keine</Muted>}</dd>
        <dt>Wiederholen</dt>
        <dd>{task.recurrence_rule ? recurrenceLabel(task.recurrence_rule) : <Muted>Nie</Muted>}</dd>
      </dl>

      {task.description && <p className="desc">{task.description}</p>}

      <div className="hr" />
      <Subtasks task={task} />
    </section>
  )
}

function Subtasks({ task }: { task: Task }) {
  const { add, update, remove } = useSubtaskActions(task.id)
  const [title, setTitle] = useState('')
  const pct = task.subtasks_total ? Math.round((task.subtasks_done / task.subtasks_total) * 100) : 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = title.trim()
    if (!value) return
    add.mutate(value, { onSuccess: () => setTitle('') })
  }

  return (
    <div className="subtasks">
      <div className="card-h">
        <span className="h-card" style={{ fontSize: 16 }}>Unteraufgaben</span>
        {task.subtasks_total > 0 && <span className="meta tnum">{task.subtasks_done}/{task.subtasks_total}</span>}
      </div>
      {task.subtasks_total > 0 && (
        <div className="bar" style={{ height: 4 }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Fortschritt">
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
      <ul>
        {task.subtasks.map((s) => (
          <li key={s.id} className={`chk${s.done ? ' done' : ''}`}>
            <button
              className={`cb sm${s.done ? ' on' : ''}`}
              role="checkbox"
              aria-checked={s.done}
              aria-label={s.title}
              onClick={() => update.mutate({ id: s.id, changes: { done: !s.done } })}
            >
              {s.done && <Icon name="check" />}
            </button>
            <span>{s.title}</span>
            <button className="chk-del" onClick={() => remove.mutate(s.id)} aria-label={`„${s.title}“ entfernen`}>
              <Icon name="x" size={15} />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="chk add">
        <Icon name="plus" size={18} />
        <label htmlFor="new-subtask" className="sr-only">Unteraufgabe hinzufügen</label>
        <input
          id="new-subtask"
          placeholder="Unteraufgabe hinzufügen"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && title && (e.stopPropagation(), setTitle(''))}
          disabled={add.isPending}
        />
      </form>
    </div>
  )
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button className="icon-btn" onClick={onClose} aria-label="Detail schließen" title="Schließen (Esc)">
      <Icon name="x" />
    </button>
  )
}

const Muted = ({ children }: { children: ReactNode }) => <span className="muted">{children}</span>
