/** Hooks für importierte Kalender (.ics per Link oder Datei). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import type { EventCategory } from './calendar'
import { api } from './client'

export interface Source {
  id: string
  name: string
  kind: 'link' | 'file'
  /** Nur der Server-Name: Der Link selbst bleibt geheim */
  host: string | null
  color: string | null
  category: EventCategory
  enabled: boolean
  last_synced_at: string | null
  last_error: string | null
  /** sollte wieder abgeglichen werden */
  due: boolean
  upcoming: number
}

export interface SourceInput {
  name: string | null
  color: string
  category: EventCategory
  url?: string
  ics?: string
}

export interface SourceTitle {
  title: string
  count: number
  course_id: string | null
  /** schon einmal festgelegt, auch „kein Kurs“ */
  decided: boolean
  suggestion: string | null
}

const KEY = ['calendar-sources'] as const
const REFRESH = ['calendar-refresh'] as const

export function useSources() {
  return useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api<Source[]>('GET', '/calendar-sources', { signal }),
    refetchInterval: 30 * 60_000,
  })
}

function useRefreshAll() {
  const qc = useQueryClient()
  return () => Promise.all([qc.invalidateQueries({ queryKey: KEY }), qc.invalidateQueries({ queryKey: ['calendar'] })])
}

/** Hält Links aktuell, solange die App offen ist. Ob etwas fällig ist, entscheidet der Server. */
export function useAutoSync() {
  const qc = useQueryClient()
  const { data, dataUpdatedAt } = useSources()
  const refreshAll = useRefreshAll()
  const { mutate } = useMutation({
    mutationKey: REFRESH,
    mutationFn: () => api<{ synced: number }>('POST', '/calendar-sources/refresh'),
    onSuccess: refreshAll,
  })
  const due = data?.some((s) => s.due) ?? false
  useEffect(() => {
    if (due && !qc.isMutating({ mutationKey: REFRESH })) mutate()
  }, [due, dataUpdatedAt, mutate, qc])
}

export function useCreateSource() {
  const refreshAll = useRefreshAll()
  return useMutation({
    mutationFn: (input: SourceInput) => api<Source>('POST', '/calendar-sources', { body: input }),
    onSuccess: refreshAll,
  })
}

export function useUpdateSource() {
  const refreshAll = useRefreshAll()
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: Partial<Omit<SourceInput, 'ics'>> & { enabled?: boolean } }) =>
      api<Source>('PATCH', `/calendar-sources/${id}`, { body: changes }),
    onSuccess: refreshAll,
  })
}

export function useSyncSource() {
  const refreshAll = useRefreshAll()
  return useMutation({
    mutationFn: ({ id, ics }: { id: string; ics?: string }) =>
      api<Source>('POST', `/calendar-sources/${id}/sync`, { body: { ics } }),
    onSuccess: refreshAll,
  })
}

export function useDeleteSource() {
  const refreshAll = useRefreshAll()
  return useMutation({ mutationFn: (id: string) => api<void>('DELETE', `/calendar-sources/${id}`), onSuccess: refreshAll })
}

export function useSourceTitles(id: string) {
  return useQuery({
    queryKey: [...KEY, id, 'titles'],
    queryFn: ({ signal }) => api<SourceTitle[]>('GET', `/calendar-sources/${id}/titles`, { signal }),
    staleTime: 0,
    gcTime: 0,
  })
}

export function useAssignTitles() {
  const refreshAll = useRefreshAll()
  return useMutation({
    mutationFn: ({ id, items }: { id: string; items: { title: string; course_id: string | null }[] }) =>
      api<void>('PUT', `/calendar-sources/${id}/titles`, { body: { items } }),
    onSuccess: refreshAll,
  })
}
