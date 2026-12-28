import type { Task } from '../../api/types'
import { Icon } from '../../components/Icon'
import { dueLabel, fmtTime, isOverdue, isSameDay } from '../../lib/dates'
import { courseColor, PRIORITY_LABEL } from '../../lib/labels'
import type { TaskGroup } from './grouping'

interface Props {
  groups: TaskGroup[]
  selectedId: string | null
  onSelect: (id: string) => void
  onToggle: (task: Task) => void
  now: Date
}

export function TaskTable({ groups, selectedId, onSelect, onToggle, now }: Props) {
  return (
    <div className="card tbl" role="table" aria-label="Aufgaben">
      <div className="tbl-h" role="row">
        <span role="columnheader"><span className="sr-only">Erledigt</span></span>
        <span role="columnheader">Aufgabe</span>
        <span role="columnheader">Kurs</span>
        <span role="columnheader">Fällig</span>
        <span role="columnheader">Prio</span>
      </div>
      {groups.map((g) => {
        const open = g.tasks.filter((t) => !t.done).length
        return (
          <div key={g.key} role="rowgroup">
            <div className={`tbl-g${g.key === 'overdue' ? ' warn' : ''}`} role="row">
              <span role="rowheader">{g.title}</span>
              <span>{open === 0 ? 'erledigt' : open !== g.tasks.length ? `${open} offen` : g.tasks.length}</span>
            </div>
            {g.tasks.map((t) => (
              <TaskRow key={t.id} task={t} selected={t.id === selectedId} onSelect={onSelect} onToggle={onToggle} now={now} />
            ))}
          </div>
        )
      })}
    </div>
  )
}

function TaskRow({ task: t, selected, onSelect, onToggle, now }: { task: Task; selected: boolean } & Pick<Props, 'onSelect' | 'onToggle' | 'now'>) {
  const overdue = !t.done && isOverdue(t.due_at, t.due_all_day, now)
  // Uhrzeit heute oder überfällig → hervorheben (wie „23:59“ im Design)
  const dueToday = !t.done && !!t.due_at && !t.due_all_day && isSameDay(new Date(t.due_at), now)

  return (
    <div
      role="row"
      className={`tbl-r${selected ? ' sel' : ''}${t.done ? ' done' : ''}`}
      onClick={() => onSelect(t.id)}
    >
      <span role="cell">
        <button
          className={`cb${t.done ? ' on' : ''}`}
          role="checkbox"
          aria-checked={t.done}
          aria-label={t.done ? `„${t.title}“ wieder öffnen` : `„${t.title}“ erledigen`}
          onClick={(e) => {
            e.stopPropagation()
            onToggle(t)
          }}
        >
          {t.done && <Icon name="check" />}
        </button>
      </span>

      <div role="cell" className="tt">
        <button className="tt-btn" aria-current={selected || undefined} onClick={(e) => (e.stopPropagation(), onSelect(t.id))}>
          {t.title}
        </button>
        {(t.subtasks_total > 0 || t.recurrence_rule || (t.in_progress && !t.done)) && (
          <div className="meta">
            {t.in_progress && !t.done && <span className="doing">In Arbeit</span>}
            {t.subtasks_total > 0 && (
              <span className="tnum" aria-label={`${t.subtasks_done} von ${t.subtasks_total} Unteraufgaben`}>
                <Icon name="checklist" size={13} />
                {t.subtasks_done}/{t.subtasks_total}
              </span>
            )}
            {t.recurrence_rule && <span aria-label="wiederholt sich"><Icon name="repeat" size={13} /></span>}
          </div>
        )}
      </div>

      <span role="cell" className="tag">
        {t.course && (
          <>
            <i className="dot" style={{ background: courseColor(t.course.color) }} />
            <span>{t.course.short_name || t.course.name}</span>
          </>
        )}
      </span>

      <span role="cell" className={`meta tnum due${overdue || dueToday ? ' hot' : ''}`}>
        {t.done && t.done_at ? fmtTime(new Date(t.done_at)) : t.due_at ? dueLabel(t.due_at, t.due_all_day, now) : ''}
      </span>

      <span role="cell">{!t.done && <span className={`pill p-${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span>}</span>
    </div>
  )
}

export function TaskTableSkeleton() {
  return (
    <div className="card tbl" aria-busy="true" aria-label="Aufgaben werden geladen">
      <div className="tbl-h"><span /><span>Aufgabe</span><span>Kurs</span><span>Fällig</span><span>Prio</span></div>
      {[62, 48, 70, 40, 55].map((w, i) => (
        <div className="tbl-r" key={i}>
          <span className="skeleton" style={{ width: 22, height: 22 }} />
          <span className="skeleton" style={{ width: `${w}%`, height: 12 }} />
          <span className="skeleton" style={{ width: 80, height: 10 }} />
          <span className="skeleton" style={{ width: 44, height: 10 }} />
          <span className="skeleton" style={{ width: 46, height: 20, borderRadius: 999 }} />
        </div>
      ))}
    </div>
  )
}
