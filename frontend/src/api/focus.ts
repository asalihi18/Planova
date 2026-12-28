/** Hooks für die Lernzeit aus dem Fokus-Timer */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { dayKey } from '../features/calendar/model'
import type { Stretch } from '../features/focus/timer'
import { useNow } from '../lib/useNow'
import { api } from './client'
import { keys } from './queries'

export interface FocusSession extends Stretch {
  id: string
}

export interface CourseTime {
  /** null = ohne Kurs */
  course_id: string | null
  week_minutes: number
  total_minutes: number
}

export interface StudyTime {
  today: string
  week_start: string
  today_minutes: number
  /** heute ganz geschaffte Fokus-Phasen */
  today_rounds: number
  week_minutes: number
  goal_minutes: number
  /** Minuten Mo … So */
  days: number[]
  courses: CourseTime[]
  /** heute, neueste zuerst */
  sessions: FocusSession[]
}

export const STUDY_TIME_KEY = ['focus'] as const

export function useStudyTime() {
  const day = dayKey(useNow())       // nach Mitternacht neu laden
  return useQuery({ queryKey: [...STUDY_TIME_KEY, day], queryFn: ({ signal }) => api<StudyTime>('GET', '/focus', { signal }) })
}

export const saveStretch = (s: Stretch) => api<FocusSession>('POST', '/focus/sessions', { body: s })

export function useDeleteSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>('DELETE', `/focus/sessions/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.tasks })
      return qc.invalidateQueries({ queryKey: STUDY_TIME_KEY })
    },
  })
}
