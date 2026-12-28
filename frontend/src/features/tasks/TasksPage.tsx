import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'

import type { ApiError } from '../../api/client'
import { useCourses } from '../../api/courses'
import { useMoveTask, useTaskCounts, useTasks, useToggleTask } from '../../api/queries'
import type { Priority, Task, TaskColumn, TaskFilters, TaskView } from '../../api/types'
import { Icon } from '../../components/Icon'
import { dueLong } from '../../lib/dates'
import { useNow } from '../../lib/useNow'
import { boardColumns, loadLayout, saveLayout, type TaskLayout } from './board'
import { groupTasks } from './grouping'
import { TaskBoard, TaskBoardSkeleton } from './TaskBoard'
import { TaskDetail } from './TaskDetail'
import { TaskDialog } from './TaskDialog'
import { TaskTable, TaskTableSkeleton } from './TaskTable'

/** Reiter oben; „hoch“ = alle offenen mit hoher Priorität. URL-Werte bleiben deutsch. */
const TABS = [
  { key: 'alle', label: 'Alle', view: 'all', count: 'all' },
  { key: 'heute', label: 'Heute', view: 'today', count: 'today' },
  { key: 'woche', label: 'Diese Woche', view: 'week', count: 'week' },
  { key: 'ueberfaellig', label: 'Überfällig', view: 'overdue', count: 'overdue' },
  { key: 'hoch', label: 'Hoch', view: 'all', count: 'high', priority: 'high' },
] as const

type TabKey = (typeof TABS)[number]['key']

interface Toast {
  text: string
  action?: { label: string; run: () => void }
}

export function TasksPage() {
  const [params, setParams] = useSearchParams()
  const tabKey = (TABS.some((t) => t.key === params.get('ansicht')) ? params.get('ansicht') : 'alle') as TabKey
  const tab = TABS.find((t) => t.key === tabKey)!
  const courseId = params.get('kurs')
  const q = params.get('q') ?? ''
  const selectedId = params.get('aufgabe')

  const [dialog, setDialog] = useState<{ task: Task | null } | null>(null)
  const [layout, setLayout] = useState(loadLayout)
  const board = layout === 'board'
  const [toast, setToast] = useState<Toast | null>(null)

  const filters: TaskFilters = {
    view: tab.view as TaskView,
    status: 'open',
    priority: 'priority' in tab ? [tab.priority as Priority] : undefined,
    course_id: courseId,
    q: q || undefined,
  }
  const showDoneToday = !board && tab.view !== 'overdue'
  const openTasks = useTasks(filters)
  const doneToday = useTasks({ ...filters, view: 'today', status: 'done' }, showDoneToday)
  const doneView = tab.view === 'today' ? 'today' : 'week'
  const doneOnBoard = useTasks({ ...filters, view: doneView, status: 'done' }, board)
  const counts = useTaskCounts()
  const { data: courses = [] } = useCourses()
  const toggle = useToggleTask()
  const moveTask = useMoveTask()
  const now = useNow()

  const groups = useMemo(
    () => groupTasks(openTasks.data ?? [], showDoneToday ? (doneToday.data ?? []) : [], now),
    [openTasks.data, doneToday.data, showDoneToday, now],
  )

  const columns = useMemo(() => boardColumns(openTasks.data ?? [], doneOnBoard.data ?? []), [openTasks.data, doneOnBoard.data])

  // ---------- URL-Zustand ----------
  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace: key === 'aufgabe' },
      ),
    [setParams],
  )
  const select = useCallback((id: string | null) => setParam('aufgabe', id), [setParam])
  const closeDetail = useCallback(() => select(null), [select])

  // ---------- Aktionen ----------
  const showToast = useCallback((t: Toast) => setToast(t), [])
  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 5000)
    return () => window.clearTimeout(id)
  }, [toast])

  const onDone = (task: Task, next: Task | null) =>
    showToast({
      text: next?.due_at ? `Erledigt · nächste am ${dueLong(next.due_at, next.due_all_day)}` : `„${task.title}“ erledigt`,
      action: next ? undefined : { label: 'Rückgängig', run: () => toggle.mutate({ id: task.id, done: false }) },
    })
  const onError = (err: Error) => showToast({ text: err.message })

  const onToggle = (task: Task) => {
    const done = !task.done
    toggle.mutate({ id: task.id, done }, { onSuccess: ({ next }) => done && onDone(task, next), onError })
  }
  const onMove = (task: Task, to: TaskColumn) =>
    moveTask.mutate({ id: task.id, status: to }, { onSuccess: ({ next }) => to === 'done' && onDone(task, next), onError })

  const changeLayout = (next: TaskLayout) => {
    saveLayout(next)
    setLayout(next)
  }

  // „N“ öffnet den Dialog (außer beim Tippen)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return
      if (el.closest('input, textarea, select, [contenteditable], dialog')) return
      e.preventDefault()
      setDialog({ task: null })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---------- Anzeige ----------
  const c = counts.data
  const course = courses.find((x) => x.id === courseId)
  const isFiltered = tabKey !== 'alle' || !!courseId || !!q
  const pending = openTasks.isPending || (board && doneOnBoard.isPending)
  const isEmpty = !pending && (board ? !Object.values(columns).some((l) => l.length) : groups.length === 0)

  return (
    <>
      <main className="main">
        <div className="top">
          <div>
            <div className="eyebrow" aria-live="polite">
              {c ? `${c.all} offen · ${c.today} heute` : ' '}
            </div>
            <h1>Aufgaben</h1>
          </div>
          <div className="r">
            <div className="seg icons" role="group" aria-label="Darstellung">
              <button type="button" aria-pressed={!board} onClick={() => changeLayout('list')}><Icon name="list" size={15} /><span>Liste</span></button>
              <button type="button" aria-pressed={board} onClick={() => changeLayout('board')}><Icon name="kanban" size={15} /><span>Board</span></button>
            </div>
            <button className="btn btn-primary" onClick={() => setDialog({ task: null })} title="Neue Aufgabe (N)">
              <Icon name="plus" />
              Aufgabe
            </button>
          </div>
        </div>

        <div className="toolbar">
          <div className="chips" role="group" aria-label="Ansicht">
            {TABS.filter((t) => t.key !== 'ueberfaellig' || (c?.overdue ?? 0) > 0 || tabKey === t.key).map((t) => (
              <button
                key={t.key}
                className={`chip${t.key === 'ueberfaellig' ? ' warn' : ''}`}
                aria-pressed={tabKey === t.key}
                onClick={() => setParam('ansicht', t.key === 'alle' ? null : t.key)}
              >
                {t.label}
                {c && (t.key === 'alle' || t.key === 'heute' || t.key === 'ueberfaellig') && <span className="c">{c[t.count]}</span>}
              </button>
            ))}
          </div>

          <div className="filters">
            {q && (
              <button className="chip" aria-pressed="true" onClick={() => setParam('q', null)} aria-label={`Suche „${q}“ entfernen`}>
                <Icon name="search" />„{q}“<Icon name="x" />
              </button>
            )}
            <label className={`chip select-chip${course ? ' active' : ''}`}>
              <Icon name="filter" />
              <span className="sr-only">Nach Kurs filtern</span>
              <select value={courseId ?? ''} onChange={(e) => setParam('kurs', e.target.value || null)}>
                <option value="">Kurs</option>
                {courses.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          </div>
        </div>

        {openTasks.isError && (
          <div className="banner-note" role="alert">
            <Icon name="wifi-off" />
            <span>
              <b>Aufgaben konnten nicht geladen werden.</b> {openTasks.error.message}.{(openTasks.error as ApiError).status !== 503 && ' Läuft das Backend?'}
            </span>
            <button className="btn btn-ghost" onClick={() => openTasks.refetch()}>Erneut versuchen</button>
          </div>
        )}

        {pending && !openTasks.isError ? (
          board ? <TaskBoardSkeleton /> : <TaskTableSkeleton />
        ) : isEmpty && !openTasks.isError ? (
          <EmptyState filtered={isFiltered} tab={tabKey} onCreate={() => setDialog({ task: null })} onReset={() => setParams({})} />
        ) : board ? (
          !isEmpty && (
            <TaskBoard columns={columns} doneHint={doneView === 'today' ? 'heute' : 'diese Woche'} selectedId={selectedId}
              onSelect={select} onMove={onMove} now={now} />
          )
        ) : (
          groups.length > 0 && <TaskTable groups={groups} selectedId={selectedId} onSelect={select} onToggle={onToggle} now={now} />
        )}
      </main>

      {selectedId && (
        <TaskDetail
          key={selectedId}
          taskId={selectedId}
          onClose={closeDetail}
          onToggle={onToggle}
          onMove={onMove}
          onEdit={(task) => setDialog({ task })}
          onDeleted={(title) => {
            closeDetail()
            showToast({ text: `„${title}“ gelöscht` })
          }}
        />
      )}

      {dialog && (
        <TaskDialog
          task={dialog.task}
          defaults={{ course_id: courseId }}
          onClose={() => setDialog(null)}
          onSaved={(task, created) => {
            setDialog(null)
            if (created) {
              select(task.id)
              showToast({ text: 'Aufgabe angelegt' })
            }
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.action && (
            <button
              onClick={() => {
                toast.action!.run()
                setToast(null)
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </>
  )
}

function EmptyState({ filtered, tab, onCreate, onReset }: { filtered: boolean; tab: TabKey; onCreate: () => void; onReset: () => void }) {
  if (!filtered) {
    return (
      <div className="card empty">
        <div className="ill"><Icon name="tasks" /></div>
        <h3>Noch keine Aufgaben</h3>
        <p>Lege deine erste Aufgabe an, z. B. das nächste Übungsblatt. Tipp: Mit der Taste N geht es am schnellsten.</p>
        <button className="btn btn-primary" onClick={onCreate}><Icon name="plus" />Erste Aufgabe anlegen</button>
      </div>
    )
  }
  if (tab === 'heute' || tab === 'woche' || tab === 'ueberfaellig') {
    return (
      <div className="card empty">
        <div className="ill ok"><Icon name="check" /></div>
        <h3>{tab === 'heute' ? 'Für heute ist alles erledigt' : tab === 'woche' ? 'Diese Woche ist frei' : 'Nichts überfällig'}</h3>
        <p>Gut gemacht. Zeit für eine Pause oder den nächsten Lernblock.</p>
      </div>
    )
  }
  return (
    <div className="card empty">
      <div className="ill"><Icon name="search" /></div>
      <h3>Keine passenden Aufgaben</h3>
      <p>Für diese Filter gibt es keine offenen Aufgaben.</p>
      <button className="btn btn-ghost" onClick={onReset}>Filter zurücksetzen</button>
    </div>
  )
}
