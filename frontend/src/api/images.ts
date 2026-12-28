/** Bilder in Notizen: laden (mit Login-Token) und im Hintergrund hochladen. */
import { type QueryClient, useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { api, ApiError, load } from './client'

const RETRY = 6000
const imageKey = (id: string) => ['note-images', id] as const

/** Noch nicht gespeicherte Bilder. Liegen außerhalb der Komponenten, damit beim Wechsel der Notiz nichts verloren geht. */
export interface Upload {
  blob: Blob
  /** null = läuft noch */
  error: string | null
  /** false = endgültig abgelehnt */
  retrying: boolean
}

const uploads = new Map<string, Upload>()
const listeners = new Set<() => void>()

function setUpload(id: string, upload: Upload | null) {
  if (upload) uploads.set(id, upload)
  else uploads.delete(id)
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Beim Abmelden: nichts unter einem anderen Konto speichern */
export function forgetUploads() {
  uploads.clear()
  listeners.forEach((l) => l())
}

window.addEventListener('beforeunload', (e) => {
  if ([...uploads.values()].some((u) => !u.error || u.retrying)) e.preventDefault()
})

/** Zufällige Kennung; crypto.randomUUID gibt es nur über https */
function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

async function send(id: string, blob: Blob) {
  try {
    await api<void>('PUT', `/note-images/${id}`, { body: blob })
    setUpload(id, null)
  } catch (err) {
    if (uploads.get(id)?.blob !== blob) return                    // inzwischen abgemeldet
    const e = err as ApiError
    const retrying = !(e.status >= 400 && e.status < 500)
    setUpload(id, { blob, error: Object.values(e.fields ?? {})[0] ?? e.message, retrying })
    if (retrying) window.setTimeout(() => uploads.get(id)?.blob === blob && void send(id, blob), RETRY)
  }
}

/** Startet das Hochladen und gibt die Kennung sofort zurück, damit das Bild gleich im Text steht. */
export function uploadImage(qc: QueryClient, blob: Blob): string {
  const id = newId()
  qc.setQueryData(imageKey(id), blob)
  setUpload(id, { blob, error: null, retrying: false })
  void send(id, blob)
  return id
}

export function useNoteImage(id: string) {
  const upload = useSyncExternalStore(subscribe, () => uploads.get(id))
  const query = useQuery({
    queryKey: imageKey(id),
    queryFn: async ({ signal }) => uploads.get(id)?.blob ?? load(`/note-images/${id}`, signal),
    staleTime: Infinity,                                          // der Inhalt zu einer Kennung ändert sich nie
  })
  return { ...query, upload }
}
