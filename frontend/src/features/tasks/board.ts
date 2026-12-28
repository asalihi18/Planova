import type { Task, TaskColumn } from '../../api/types'

export const COLUMNS: { key: TaskColumn; title: string }[] = [
  { key: 'todo', title: 'To do' },
  { key: 'doing', title: 'In Arbeit' },
  { key: 'done', title: 'Erledigt' },
]

export const columnOf = (t: Task): TaskColumn => (t.done ? 'done' : t.in_progress ? 'doing' : 'todo')

/** Offene stehen schon nach Fälligkeit sortiert, Erledigtes kommt mit dem Neuesten zuerst. */
export function boardColumns(open: Task[], done: Task[]): Record<TaskColumn, Task[]> {
  const columns: Record<TaskColumn, Task[]> = { todo: [], doing: [], done: [] }
  // Kurz nach dem Verschieben steht eine Aufgabe noch in der alten Liste (oder in beiden)
  const seen = new Set<string>()
  for (const t of [...open, ...done]) {
    if (seen.has(t.id)) continue
    seen.add(t.id)
    columns[columnOf(t)].push(t)
  }
  const byDue = (a: Task, b: Task) => (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity) || 0
  columns.todo.sort(byDue)
  columns.doing.sort(byDue)
  columns.done.sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
  return columns
}

export type TaskLayout = 'list' | 'board'
const KEY = 'planova-tasks-layout'

export const loadLayout = (): TaskLayout => (localStorage.getItem(KEY) === 'board' ? 'board' : 'list')
export const saveLayout = (layout: TaskLayout) => localStorage.setItem(KEY, layout)
