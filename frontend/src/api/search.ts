/** Suche über alle Bereiche. */
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api } from './client'

export type HitKind = 'task' | 'event' | 'study_block' | 'note' | 'course' | 'topic' | 'habit'
export type SearchArea = 'tasks' | 'calendar' | 'notes' | 'courses' | 'habits'

export interface SearchHit {
  kind: HitKind
  id: string
  title: string
  /** Textstelle rund um den Treffer */
  snippet: string | null
  /** Ort, Thema, Vortragende, Tags bzw. passende Teilaufgaben */
  detail: string | null
  course: { id: string; name: string; color: string } | null
  at: string | null
  all_day: boolean
  recurring: boolean
  state: 'open' | 'done' | 'skipped' | 'archived'
}

export interface SearchGroup {
  area: SearchArea
  total: number
  hits: SearchHit[]
}

export function useSearch(q: string) {
  return useQuery({
    queryKey: ['search', q],
    queryFn: ({ signal }) => api<{ total: number; groups: SearchGroup[] }>('GET', '/search', { query: { q }, signal }),
    enabled: q !== '',
    placeholderData: keepPreviousData,
    staleTime: 0,           // Einträge können sich überall geändert haben
    gcTime: 60_000,
  })
}
