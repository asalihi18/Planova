/** Hooks für den Kalender: Termine, Lernblöcke und Fristen in einem Zeitraum. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from './client'
import type { Priority } from './types'

export type EventCategory = 'lecture' | 'appointment' | 'private'
export type BlockStatus = 'planned' | 'done' | 'skipped'

export interface CalEvent {
  id: string
  title: string
  category: EventCategory
  description: string | null
  location: string | null
  /** Beginn dieses Vorkommens (bei Serien) */
  starts_at: string
  ends_at: string | null
  all_day: boolean
  course_id: string | null
  recurrence_rule: string | null
  remind_minutes_before: number | null
  /** aus einem importierten Kalender */
  source_id: string | null
  /** Beginn der Serie bzw. des Termins */
  series_starts_at: string
}

export interface StudyBlock {
  id: string
  title: string
  course_id: string | null
  topic_id: string | null
  task_id: string | null
  starts_at: string
  ends_at: string
  pomodoros_planned: number | null
  status: BlockStatus
}

export interface Deadline {
  id: string
  title: string
  due_at: string
  due_all_day: boolean
  done: boolean
  priority: Priority
  course_id: string | null
}

export interface CalendarData {
  events: CalEvent[]
  study_blocks: StudyBlock[]
  deadlines: Deadline[]
}

export interface EventInput {
  title: string
  category: EventCategory
  description: string | null
  location: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  course_id: string | null
  recurrence_rule: string | null
  remind_minutes_before: number | null
}

export interface BlockInput {
  title: string
  course_id: string | null
  topic_id: string | null
  starts_at: string
  ends_at: string
  status?: BlockStatus
}

const KEY = ['calendar'] as const

export function useCalendar(start: Date, end: Date, enabled = true) {
  const s = start.toISOString()
  const e = end.toISOString()
  return useQuery({
    queryKey: [...KEY, s, e],
    queryFn: ({ signal }) => api<CalendarData>('GET', '/calendar', { query: { start: s, end: e }, signal }),
    placeholderData: keepPreviousData,
    enabled,
  })
}

function useRefresh() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: KEY })
}

export function useSaveEvent() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<EventInput> }) =>
      id ? api<CalEvent>('PATCH', `/events/${id}`, { body: input }) : api<CalEvent>('POST', '/events', { body: input }),
    onSuccess: refresh,
  })
}

export function useDeleteEvent() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (id: string) => api<void>('DELETE', `/events/${id}`), onSuccess: refresh })
}

export function useSaveBlock() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<BlockInput> }) =>
      id
        ? api<StudyBlock>('PATCH', `/study-blocks/${id}`, { body: input })
        : api<StudyBlock>('POST', '/study-blocks', { body: input }),
    onSuccess: refresh,
  })
}

export function useDeleteBlock() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (id: string) => api<void>('DELETE', `/study-blocks/${id}`), onSuccess: refresh })
}
