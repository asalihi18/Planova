/** Hooks für Routinen. Eine Abfrage liefert alles: Liste, Streaks und die letzten 26 Wochen. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { dayKey } from '../features/calendar/model'
import { useNow } from '../lib/useNow'
import { api } from './client'

export type Frequency = 'daily' | 'weekly'

export interface Habit {
  id: string
  title: string
  description: string | null
  frequency: Frequency
  target_per_week: number
  /** 1 = Mo … 7 = So */
  preferred_days: number[] | null
  /** Ortszeit „HH:MM:SS“ */
  remind_at: string | null
  course_id: string | null
  archived: boolean
  start: string
  /** erledigte Tage dieser Woche, „JJJJ-MM-TT“ */
  week_done: string[]
  week_expected: number
  due_today: boolean
  done_today: boolean
  /** Tage (daily) bzw. Wochen (weekly) */
  streak: number
  best_streak: number
  rate: number | null
}

export interface HabitSummary {
  streak: number
  best_streak: number
  days_done: string[]
  week_done: number
  week_expected: number
  day_rate: number | null
  best_weekday: number | null
  best_weekday_rate: number | null
}

export interface HeatDay {
  day: string
  done: number
  active: number
}

export interface Habits {
  today: string
  week_start: string
  due_today: number
  done_today: number
  habits: Habit[]
  archived: Habit[]
  summary: HabitSummary
  heat: HeatDay[]
}

export interface HabitInput {
  title: string
  description: string | null
  frequency: Frequency
  target_per_week: number
  preferred_days: number[] | null
  remind_at: string | null
  course_id: string | null
}

const KEY = ['habits'] as const

export function useHabits() {
  const day = dayKey(useNow())       // nach Mitternacht neu laden
  return useQuery({ queryKey: [...KEY, day], queryFn: ({ signal }) => api<Habits>('GET', '/habits', { signal }) })
}

function useRefresh() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: KEY })
}

export function useSaveHabit() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<HabitInput> & { archived?: boolean } }) =>
      id ? api<Habit>('PATCH', `/habits/${id}`, { body: input }) : api<Habit>('POST', '/habits', { body: input }),
    onSuccess: refresh,
  })
}

export function useDeleteHabit() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (id: string) => api<void>('DELETE', `/habits/${id}`), onSuccess: refresh })
}

/** Tag abhaken oder Haken entfernen. Der Kreis springt sofort um, Streak und Quote kommen vom Server. */
export function useCheckHabit() {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: KEY,
    mutationFn: ({ id, day, done }: { id: string; day: string; done: boolean }) =>
      api<Habit>(done ? 'PUT' : 'DELETE', `/habits/${id}/days/${day}`),
    onMutate: async ({ id, day, done }) => {
      await qc.cancelQueries({ queryKey: KEY })
      qc.setQueriesData<Habits>({ queryKey: KEY }, (data) => data && withDay(data, id, day, done))
    },
    // Bei schnellem Abhaken mehrerer Kreise erst nach der letzten Anfrage neu laden
    onSettled: () => {
      if (qc.isMutating({ mutationKey: KEY }) === 1) return qc.invalidateQueries({ queryKey: KEY })
    },
  })
}

function withDay(data: Habits, id: string, day: string, done: boolean): Habits {
  const habits = data.habits.map((h) => {
    if (h.id !== id) return h
    const week_done = h.week_done.filter((d) => d !== day)
    if (done) week_done.push(day)
    return { ...h, week_done, done_today: day === data.today ? done : h.done_today }
  })
  const days_done = [...new Set(habits.flatMap((h) => h.week_done))]
  return {
    ...data,
    habits,
    done_today: habits.filter((h) => h.done_today).length,
    summary: { ...data.summary, days_done },
  }
}
