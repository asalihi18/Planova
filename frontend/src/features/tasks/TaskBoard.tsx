import { type DragEvent, useEffect, useRef, useState } from 'react'

import type { Task, TaskColumn } from '../../api/types'
import { Icon } from '../../components/Icon'
import { dueLabel, fmtTime, isOverdue, isSameDay } from '../../lib/dates'
import { courseColor, PRIORITY_LABEL } from '../../lib/labels'
import { columnOf, COLUMNS } from './board'

interface Props {
  columns: Record<TaskColumn, Task[]>
  /** Zeitraum der erledigten Aufgaben, z. B. „diese Woche“ */
  doneHint: string
  selectedId: string | null
  onSelect: (id: string) => void
  onMove: (task: Task, to: TaskColumn) => void
  now: Date
}

const EMPTY: Record<TaskColumn, string> = {
  todo: 'Nichts offen',
  doing: 'Verschieb eine Aufgabe hierher, wenn du damit anfängst',
  done: 'Noch nichts erledigt',
}
const titleId = (id: string) => `board-${id}`

export function TaskBoard({ columns, doneHint, selectedId, onSelect, onMove, now }: Props) {
  const [dragged, setDragged] = useState<Task | null>(null)
  const [over, setOver] = useState<TaskColumn | null>(null)
  const [message, setMessage] = useState('')

  // Nach dem Verschieben per Auswahl steht die Karte in einer anderen Spalte: Tastatur-Fokus mitnehmen
  const moved = useRef<string | null>(null)
  useEffect(() => {
    if (!moved.current || document.activeElement !== document.body) return
    document.getElementById(titleId(moved.current))?.focus()
    moved.current = null
  })

  const move = (task: Task, to: TaskColumn) => {
    if (columnOf(task) === to) return
    setMessage(`„${task.title}“ verschoben nach ${COLUMNS.find((c) => c.key === to)!.title}`)
    onMove(task, to)
  }
  const dropTarget = (key: TaskColumn) => ({
    onDragOver: (e: DragEvent) => {
      if (!dragged) return                                  // Dateien und Text von außerhalb
      e.preventDefault()
      setOver(key)
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null),
    onDrop: (e: DragEvent) => {
      if (!dragged) return
      e.preventDefault()
      move(dragged, key)
      setDragged(null)
      setOver(null)
    },
  })

  return (
    <div className="board">
      {COLUMNS.map(({ key, title }) => (
        <section key={key} aria-labelledby={`col-${key}`} {...dropTarget(key)}
          className={`col${over === key && dragged && columnOf(dragged) !== key ? ' over' : ''}`}>
          <h2 id={`col-${key}`}>
            {title} <span className="n tnum">{columns[key].length}</span>
            {key === 'done' && <span className="when">{doneHint}</span>}
          </h2>
          {columns[key].length === 0 && <p className="none">{EMPTY[key]}</p>}
          <ul>
            {columns[key].map((t) => (
              <Card key={t.id} task={t} column={key} selected={t.id === selectedId} dragging={dragged?.id === t.id} now={now}
                onSelect={onSelect}
                onMove={(to) => {
                  moved.current = t.id
                  move(t, to)
                }}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', t.title)       // Firefox zieht sonst nicht
                  setDragged(t)
                }}
                onDragEnd={() => (setDragged(null), setOver(null))} />
            ))}
          </ul>
        </section>
      ))}
      <p className="sr-only" aria-live="polite">{message}</p>
    </div>
  )
}

function Card({ task: t, column, selected, dragging, now, onSelect, onMove, onDragStart, onDragEnd }: {
  task: Task
  column: TaskColumn
  selected: boolean
  dragging: boolean
  now: Date
  onSelect: (id: string) => void
  onMove: (to: TaskColumn) => void
  onDragStart: (e: DragEvent) => void
  onDragEnd: () => void
}) {
  const hot = !t.done && !!t.due_at && (isOverdue(t.due_at, t.due_all_day, now) || (!t.due_all_day && isSameDay(new Date(t.due_at), now)))
  const when = t.done && t.done_at ? doneLabel(t.done_at, now) : t.due_at && dueLabel(t.due_at, t.due_all_day, now)

  return (
    <li className={`tcard${selected ? ' sel' : ''}${t.done ? ' done' : ''}${dragging ? ' drag' : ''}`}
      draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={() => onSelect(t.id)}>
      <div className="r1">
        <button id={titleId(t.id)} type="button" className="ttl" aria-current={selected || undefined}
          onClick={(e) => (e.stopPropagation(), onSelect(t.id))}>
          {t.title}
        </button>
        {/* Ohne Ziehen: am Handy und mit der Tastatur */}
        <span className="mv" onClick={(e) => e.stopPropagation()}>
          <Icon name="chev-d" size={16} />
          <select value={column} aria-label={`„${t.title}“ verschieben`} title="Verschieben" onChange={(e) => onMove(e.target.value as TaskColumn)}>
            {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
          </select>
        </span>
      </div>
      {t.course && (
        <span className="tag"><i className="dot" style={{ background: courseColor(t.course.color) }} /><span>{t.course.short_name || t.course.name}</span></span>
      )}
      <div className="r2 meta">
        {!t.done && <span className={`pill p-${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span>}
        {when && <span className={`tnum${hot ? ' hot' : ''}`}>{when}</span>}
        {t.subtasks_total > 0 && (
          <span className="tnum sub" aria-label={`${t.subtasks_done} von ${t.subtasks_total} Unteraufgaben`}>
            <Icon name="checklist" size={13} />{t.subtasks_done}/{t.subtasks_total}
          </span>
        )}
        {t.recurrence_rule && <span aria-label="wiederholt sich"><Icon name="repeat" size={13} /></span>}
      </div>
    </li>
  )
}

function doneLabel(iso: string, now: Date): string {
  const d = new Date(iso)
  return isSameDay(d, now) ? fmtTime(d) : d.toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '')
}

export function TaskBoardSkeleton() {
  return (
    <div className="board" aria-busy="true" aria-label="Aufgaben werden geladen">
      {COLUMNS.map((c, i) => (
        <div className="col" key={c.key}>
          <h2>{c.title}</h2>
          {Array.from({ length: 3 - i }, (_, k) => <span key={k} className="skeleton" />)}
        </div>
      ))}
    </div>
  )
}
