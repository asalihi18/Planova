/** Hooks für Kurse und Themen (Bereich „Lernen“). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from './client'
import { keys } from './queries'
import type { Course, CourseDetail, CourseInput, CourseStatus, Level, Topic, WeakTopic } from './types'

type StatusFilter = CourseStatus | 'all'

export function useCourses(status: StatusFilter = 'active') {
  return useQuery({
    queryKey: keys.courseList(status),
    queryFn: ({ signal }) => api<Course[]>('GET', '/courses', { query: { status }, signal }),
  })
}

export function useCourse(id: string | undefined) {
  return useQuery({
    queryKey: keys.course(id ?? ''),
    queryFn: ({ signal }) => api<CourseDetail>('GET', `/courses/${id}`, { signal }),
    enabled: !!id,
  })
}

export function useWeakTopics(limit = 5) {
  return useQuery({
    queryKey: [...keys.weakTopics, limit],
    queryFn: ({ signal }) => api<WeakTopic[]>('GET', '/topics/weak', { query: { limit }, signal }),
  })
}

/** Nach Änderungen an Kursen: Kurse, Themen und Aufgaben (Kursname/-farbe) neu laden. */
function useRefresh() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.courses }),
      qc.invalidateQueries({ queryKey: keys.tasks }),
    ])
}

export function useCreateCourse() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (input: CourseInput) => api<CourseDetail>('POST', '/courses', { body: input }),
    onSuccess: refresh,
  })
}

export function useUpdateCourse() {
  const qc = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: Partial<CourseInput> }) =>
      api<CourseDetail>('PATCH', `/courses/${id}`, { body: changes }),
    onSuccess: (course) => {
      qc.setQueryData(keys.course(course.id), course)
      return refresh()
    },
  })
}

export function useDeleteCourse() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>('DELETE', `/courses/${id}`),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: keys.course(id) })
      return Promise.all([
        qc.invalidateQueries({ queryKey: keys.courses, predicate: (q) => q.queryKey[2] !== id }),
        qc.invalidateQueries({ queryKey: keys.tasks }),
      ])
    },
  })
}

// ---------- Themen ----------

/** Lernstand-Fortschritt wie im Backend: Summe der Stufen / (3 × Anzahl). */
function withStats(course: CourseDetail, topics: Topic[]): CourseDetail {
  const total = topics.length
  const sum = topics.reduce((n, t) => n + t.level, 0)
  return {
    ...course,
    topics,
    topics_total: total,
    topics_understood: topics.filter((t) => t.level >= 2).length,
    progress: total ? Math.round((100 * sum) / (3 * total)) : 0,
  }
}

export function useTopicActions(courseId: string) {
  const qc = useQueryClient()
  const key = keys.course(courseId)
  const refresh = () => qc.invalidateQueries({ queryKey: keys.courses })

  const patchCache = (change: (topics: Topic[]) => Topic[]) =>
    qc.setQueryData<CourseDetail>(key, (c) => (c ? withStats(c, change(c.topics)) : c))

  const add = useMutation({
    mutationFn: (title: string) => api<Topic>('POST', `/courses/${courseId}/topics`, { body: { title } }),
    onSuccess: (topic) => {
      patchCache((ts) => [...ts, topic])
      return refresh()
    },
  })

  const update = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: { title?: string; level?: Level } }) =>
      api<Topic>('PATCH', `/topics/${id}`, { body: changes }),
    onMutate: async ({ id, changes }) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<CourseDetail>(key)
      patchCache((ts) => ts.map((t) => (t.id === id ? { ...t, ...changes } : t)))
      return { before }
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(key, ctx.before),
    onSuccess: (topic) => patchCache((ts) => ts.map((t) => (t.id === topic.id ? topic : t))),
    onSettled: refresh,
  })

  const remove = useMutation({
    mutationFn: (id: string) => api<void>('DELETE', `/topics/${id}`),
    onSuccess: (_r, id) => {
      patchCache((ts) => ts.filter((t) => t.id !== id))
      return refresh()
    },
  })

  return { add, update, remove }
}

/** Lernstand eines Themas außerhalb der Kursseite ändern (z. B. „Schwache Themen“). */
export function useSetTopicLevel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, level }: { id: string; level: Level }) => api<Topic>('PATCH', `/topics/${id}`, { body: { level } }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.courses }),
  })
}
