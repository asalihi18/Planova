/** Hooks für Erinnerungen. Der Server berechnet sie aus Terminen, Fristen und Routinen. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from './client'

export interface Reminder {
  kind: 'event' | 'block' | 'task' | 'habit'
  /** null = mehrere Routinen zusammengefasst */
  id: string | null
  title: string
  detail: string | null
  remind_at: string
  /** Beginn bzw. Frist */
  at: string
  /** danach hinfällig */
  until: string | null
  all_day: boolean
}

export interface Reminders {
  today: string
  seen_at: string | null
  items: Reminder[]
}

export const REMINDERS_KEY = ['reminders'] as const

export function useReminderList() {
  return useQuery({
    queryKey: REMINDERS_KEY,
    queryFn: ({ signal }) => api<Reminders>('GET', '/reminders', { signal }),
    // Auch im Hintergrund, damit nichts gemeldet wird, was am Handy schon erledigt ist
    refetchInterval: 5 * 60_000,
    refetchIntervalInBackground: true,
  })
}

export function useMarkSeen() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ seen_at: string }>('PUT', '/reminders/seen'),
    onSuccess: ({ seen_at }) => qc.setQueryData<Reminders>(REMINDERS_KEY, (d) => d && { ...d, seen_at }),
  })
}
