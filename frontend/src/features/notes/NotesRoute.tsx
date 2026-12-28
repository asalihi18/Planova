import { lazy, Suspense } from 'react'

// Der Texteditor ist groß und wird erst geladen, wenn man ihn braucht
const NotesPage = lazy(() => import('./NotesPage'))

export function NotesRoute() {
  return <Suspense fallback={<main className="main" aria-busy="true" />}><NotesPage /></Suspense>
}
