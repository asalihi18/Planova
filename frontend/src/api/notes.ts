/** Hooks für Notizen. Text wird automatisch gespeichert (useAutosave), alles andere sofort. */
import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import { api, ApiError } from './client'

export type LinkKind = 'task' | 'event' | 'study_block' | 'note'

export interface LinkTarget {
  kind: LinkKind
  target_id: string
  title: string
  at: string | null
  recurring: boolean
  done: boolean
}

export interface NoteLink extends LinkTarget {
  id: string
}

export interface NoteListItem {
  id: string
  title: string
  excerpt: string
  pinned: boolean
  course_id: string | null
  tags: string[]
  created_at: string
  updated_at: string
}

export interface NoteList {
  total: number
  pinned_total: number
  items: NoteListItem[]
}

export interface Note {
  id: string
  title: string
  /** Markdown */
  content: string
  pinned: boolean
  course_id: string | null
  tags: string[]
  links: NoteLink[]
  created_at: string
  updated_at: string
}

export interface NoteFilter {
  q?: string
  pinned?: boolean
  course_id?: string
  tag?: string
}

type NoteText = Partial<Pick<Note, 'title' | 'content'>>
type NoteMeta = Partial<Pick<Note, 'pinned' | 'course_id' | 'tags'>>

const KEY = ['notes'] as const
const LISTS = [...KEY, 'list'] as const
const TAGS = [...KEY, 'tags'] as const
const detailKey = (id: string) => [...KEY, 'detail', id] as const

// ---------- Lesen ----------

export function useNotes(filter: NoteFilter = {}) {
  return useQuery({
    queryKey: [...LISTS, filter],
    queryFn: ({ signal }) => api<NoteList>('GET', '/notes', { query: { ...filter }, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useNoteTags() {
  return useQuery({
    queryKey: TAGS,
    queryFn: ({ signal }) => api<{ name: string; count: number }[]>('GET', '/notes/tags', { signal }),
  })
}

export function useNote(id: string) {
  return useQuery({
    queryKey: detailKey(id),
    queryFn: async ({ signal }) => {
      // Läuft gerade ein Speichern, erst danach lesen – sonst käme der alte Text zurück
      await queue.get(id)?.catch(() => undefined)
      const note = await api<Note>('GET', `/notes/${id}`, { signal })
      return { ...note, ...drafts.get(id) }
    },
  })
}

export function useLinkTargets(id: string, q: string) {
  return useQuery({
    queryKey: [...KEY, 'targets', id, q],
    queryFn: ({ signal }) => api<LinkTarget[]>('GET', `/notes/${id}/link-targets`, { query: { q }, signal }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  })
}

// ---------- Schreiben ----------

/** Noch nicht gespeicherter Text je Notiz. Liegt außerhalb der Komponenten, damit beim Wechsel nichts verloren geht. */
const drafts = new Map<string, NoteText>()
/** Letzte Anfrage je Notiz: Änderungen laufen nacheinander, damit die neueste gewinnt. */
const queue = new Map<string, Promise<unknown>>()

export const hasDraft = (id: string) => drafts.has(id)

function enqueue<T>(id: string, run: () => Promise<T>): Promise<T> {
  const next = (queue.get(id) ?? Promise.resolve()).catch(() => undefined).then(run)
  queue.set(id, next)
  const done = () => {
    if (queue.get(id) === next) queue.delete(id)
  }
  next.then(done, done)
  return next
}

async function patchNote(qc: QueryClient, id: string, changes: NoteText & NoteMeta): Promise<Note> {
  await qc.cancelQueries({ queryKey: detailKey(id) })
  qc.setQueryData<Note>(detailKey(id), (old) => old && { ...old, ...changes, ...drafts.get(id) })
  const note = await enqueue(id, () => api<Note>('PATCH', `/notes/${id}`, { body: changes }))
  storeNote(qc, note)
  return note
}

/** Antwort des Servers übernehmen, aber neuere Eingaben behalten. */
function storeNote(qc: QueryClient, note: Note) {
  qc.setQueryData<Note>(detailKey(note.id), { ...note, ...drafts.get(note.id) })
  void qc.invalidateQueries({ queryKey: LISTS })
}

export function useCreateNote() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { course_id?: string | null }) => api<Note>('POST', '/notes', { body: input }),
    onSuccess: (note) => storeNote(qc, note),
  })
}

export function useUpdateNote(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (changes: NoteMeta) => patchNote(qc, id, changes),
    onSuccess: (_, changes) => changes.tags && qc.invalidateQueries({ queryKey: TAGS }),
    onError: () => qc.invalidateQueries({ queryKey: detailKey(id) }),
  })
}

export function useDeleteNote() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => {
      drafts.delete(id)
      return enqueue(id, () => api<void>('DELETE', `/notes/${id}`))
    },
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: detailKey(id) })
      // auch andere Notizen: Verknüpfungen zur gelöschten sind weg
      return qc.invalidateQueries({ queryKey: KEY })
    },
  })
}

export function useNoteLinks(id: string) {
  const qc = useQueryClient()
  const onSuccess = (note: Note) => {
    storeNote(qc, note)
    void qc.invalidateQueries({ queryKey: [...KEY, 'targets'] })
    // Die Gegenseite einer Notiz-Verknüpfung zeigt sie ebenfalls an
    void qc.invalidateQueries({ queryKey: [...KEY, 'detail'], predicate: (q) => q.queryKey[2] !== id })
  }
  const add = useMutation({
    mutationFn: (t: LinkTarget) =>
      enqueue(id, () => api<Note>('POST', `/notes/${id}/links`, { body: { kind: t.kind, target_id: t.target_id } })),
    onSuccess,
  })
  const remove = useMutation({
    mutationFn: (linkId: string) => enqueue(id, () => api<Note>('DELETE', `/notes/${id}/links/${linkId}`)),
    onSuccess,
  })
  return { add, remove }
}

// ---------- Automatisch speichern ----------

export type SaveState = { status: 'saved' | 'dirty' | 'saving' } | { status: 'error'; message: string }

const PAUSE = 900        // so lange nach dem letzten Tastendruck wird gespeichert
const RETRY = 6000

export function useAutosave(id: string) {
  const qc = useQueryClient()
  const [state, setState] = useState<SaveState>({ status: drafts.has(id) ? 'dirty' : 'saved' })
  const timer = useRef(0)
  const running = useRef(false)
  const mounted = useRef(false)

  const flush = useCallback(async function flush() {
    window.clearTimeout(timer.current)
    if (running.current) return          // danach geht es mit dem neuesten Stand weiter
    running.current = true
    try {
      for (let changes = drafts.get(id); changes; changes = drafts.get(id)) {
        setState({ status: 'saving' })
        const sent = changes
        await patchNote(qc, id, sent)
        if (drafts.get(id) === sent) {
          drafts.delete(id)
          setState({ status: 'saved' })
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) drafts.delete(id)      // anderswo gelöscht
      else if (mounted.current) timer.current = window.setTimeout(flush, RETRY)
      setState({ status: 'error', message: (err as Error).message })
    } finally {
      running.current = false
    }
  }, [id, qc])

  const change = useCallback((changes: NoteText) => {
    drafts.set(id, { ...drafts.get(id), ...changes })
    setState((s) => (s.status === 'dirty' ? s : { status: 'dirty' }))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, PAUSE)
  }, [id, flush])

  useEffect(() => {
    mounted.current = true
    if (drafts.has(id)) timer.current = window.setTimeout(flush)
    const onHide = () => document.visibilityState === 'hidden' && void flush()
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!drafts.size) return
      void flush()
      e.preventDefault()                 // Browser fragt nach, statt Text zu verlieren
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      mounted.current = false
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      void flush()                       // beim Wechsel zu einer anderen Notiz sofort sichern
    }
  }, [id, flush])

  return { state, change, flush }
}
