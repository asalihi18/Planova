/** TanStack-Query-Hooks für die API. */
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { api } from './client'
import type { Profile, ProfileInput, Task, TaskCounts, TaskFilters, TaskInput } from './types'

export const keys = {
  tasks: ['tasks'] as const,
  taskList: (f: TaskFilters) => ['tasks', 'list', f] as const,
  taskCounts: ['tasks', 'counts'] as const,
  task: (id: string) => ['tasks', 'one', id] as const,
  courses: ['courses'] as const,
  courseList: (status: string) => ['courses', 'list', status] as const,
  course: (id: string) => ['courses', 'one', id] as const,
  weakTopics: ['courses', 'weak'] as const,
  me: ['me'] as const,
}

// ---------- Lesen ----------

export function useTasks(filters: TaskFilters, enabled = true) {
  return useQuery({
    queryKey: keys.taskList(filters),
    queryFn: ({ signal }) => api<Task[]>('GET', '/tasks', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useTaskCounts() {
  return useQuery({
    queryKey: keys.taskCounts,
    queryFn: ({ signal }) => api<TaskCounts>('GET', '/tasks/counts', { signal }),
  })
}

export function useTask(id: string | null) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: keys.task(id ?? ''),
    queryFn: ({ signal }) => api<Task>('GET', `/tasks/${id}`, { signal }),
    enabled: !!id,
    // Sofort anzeigen, was schon in einer Liste steht
    initialData: () => (id ? findInLists(qc, id) : undefined),
    initialDataUpdatedAt: () => qc.getQueryState(keys.tasks)?.dataUpdatedAt,
  })
}

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: ({ signal }) => api<Profile>('GET', '/me', { signal }),
    staleTime: 5 * 60_000,
  })
}

export function useUpdateMe() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (changes: ProfileInput) => api<Profile>('PATCH', '/me', { body: changes }),
    onSuccess: (me, changes) => {
      qc.setQueryData(keys.me, me)
      // Mit der Zeitzone verschiebt sich „heute“ überall, das Wochenziel steht bei der Lernzeit
      if (changes.timezone) return qc.invalidateQueries()
      if (changes.weekly_study_goal_minutes) return qc.invalidateQueries({ queryKey: ['focus'] })
    },
  })
}

// ---------- Hilfen für den Cache ----------

function findInLists(qc: QueryClient, id: string): Task | undefined {
  for (const [, list] of qc.getQueriesData<Task[]>({ queryKey: ['tasks', 'list'] })) {
    const hit = list?.find((t) => t.id === id)
    if (hit) return hit
  }
  return undefined
}

/** Eine Aufgabe überall im Cache ersetzen (Listen und Einzelansicht). */
function patchTask(qc: QueryClient, id: string, change: (t: Task) => Task) {
  qc.setQueriesData<Task[]>({ queryKey: ['tasks', 'list'] }, (list) =>
    list?.map((t) => (t.id === id ? change(t) : t)),
  )
  qc.setQueryData<Task>(keys.task(id), (t) => (t ? change(t) : t))
}

function storeTask(qc: QueryClient, task: Task) {
  patchTask(qc, task.id, () => task)
  qc.setQueryData(keys.task(task.id), task)
}

function useInvalidateTasks() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: keys.tasks })
}

// ---------- Schreiben ----------

export function useCreateTask() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: (input: TaskInput) => api<Task>('POST', '/tasks', { body: input }),
    onSuccess: invalidate,
  })
}

export function useUpdateTask() {
  const qc = useQueryClient()
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: Partial<TaskInput> }) =>
      api<Task>('PATCH', `/tasks/${id}`, { body: changes }),
    onSuccess: (task) => {
      storeTask(qc, task)
      return invalidate()
    },
  })
}

/** Erledigen / wieder öffnen — sofort sichtbar, wird bei Fehler zurückgedreht. */
export function useToggleTask() {
  const qc = useQueryClient()
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      done
        ? api<{ task: Task; next: Task | null }>('POST', `/tasks/${id}/complete`).then((r) => r)
        : api<Task>('POST', `/tasks/${id}/reopen`).then((task) => ({ task, next: null })),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: keys.tasks })
      const snapshot = qc.getQueriesData({ queryKey: keys.tasks })
      patchTask(qc, id, (t) => ({ ...t, done, done_at: done ? new Date().toISOString() : null }))
      return { snapshot }
    },
    onError: (_err, _vars, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSuccess: ({ task }) => storeTask(qc, task),
    onSettled: invalidate,
  })
}

export function useDeleteTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>('DELETE', `/tasks/${id}`),
    onSuccess: (_r, id) => {
      qc.setQueriesData<Task[]>({ queryKey: ['tasks', 'list'] }, (list) => list?.filter((t) => t.id !== id))
      // Die gelöschte Aufgabe nicht noch einmal laden (sonst 404)
      return qc.invalidateQueries({
        queryKey: keys.tasks,
        predicate: (q) => !(q.queryKey[1] === 'one' && q.queryKey[2] === id),
      })
    },
  })
}

// ---------- Unteraufgaben ----------

export function useSubtaskActions(taskId: string) {
  const qc = useQueryClient()
  const invalidate = useInvalidateTasks()
  const done = (task: Task) => {
    storeTask(qc, task)
    return invalidate()
  }

  const add = useMutation({
    mutationFn: (title: string) => api<Task>('POST', `/tasks/${taskId}/subtasks`, { body: { title } }),
    onSuccess: done,
  })
  const update = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: { title?: string; done?: boolean } }) =>
      api<Task>('PATCH', `/tasks/${taskId}/subtasks/${id}`, { body: changes }),
    onMutate: ({ id, changes }) => {
      patchTask(qc, taskId, (t) => {
        const subtasks = t.subtasks.map((s) => (s.id === id ? { ...s, ...changes } : s))
        return { ...t, subtasks, subtasks_done: subtasks.filter((s) => s.done).length }
      })
    },
    onSuccess: done,
    onError: invalidate,
  })
  const remove = useMutation({
    mutationFn: (id: string) => api<Task>('DELETE', `/tasks/${taskId}/subtasks/${id}`),
    onSuccess: done,
  })
  return { add, update, remove }
}
