import type { Task } from '../../api/types'
import { addDays, startOfDay, startOfWeek } from '../../lib/dates'

export interface TaskGroup {
  key: string
  title: string
  tasks: Task[]
}

/** Offene Aufgaben nach Fälligkeit gruppieren; heute Erledigtes kommt unter „Heute“. */
export function groupTasks(open: Task[], doneToday: Task[], now = new Date()): TaskGroup[] {
  const today = startOfDay(now)
  const tomorrow = addDays(today, 1)
  const nextWeek = addDays(startOfWeek(now), 7)

  const groups: TaskGroup[] = [
    { key: 'overdue', title: 'Überfällig', tasks: [] },
    { key: 'today', title: 'Heute', tasks: [] },
    { key: 'week', title: 'Diese Woche', tasks: [] },
    { key: 'later', title: 'Später', tasks: [] },
    { key: 'none', title: 'Ohne Datum', tasks: [] },
  ]
  const [overdue, todayG, week, later, none] = groups

  for (const t of open) {
    if (!t.due_at) {
      none.tasks.push(t)
      continue
    }
    const due = new Date(t.due_at)
    const dueDay = startOfDay(due)
    if (dueDay < today) overdue.tasks.push(t)
    else if (dueDay < tomorrow) todayG.tasks.push(t)
    else if (due < nextWeek) week.tasks.push(t)
    else later.tasks.push(t)
  }
  // Heute Erledigtes unter „Heute“; doppelte vermeiden, solange ein abgehakter Eintrag noch in „open“ steht
  const openIds = new Set(open.map((t) => t.id))
  todayG.tasks.push(...doneToday.filter((t) => !openIds.has(t.id)))

  return groups.filter((g) => g.tasks.length > 0)
}
