import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark' | 'auto'
const KEY = 'planova-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

let theme = (localStorage.getItem(KEY) as Theme | null) ?? 'auto'
let dark = false

/** Klasse am <html> und Farbe der Browser-Leiste am Handy */
function apply() {
  dark = theme === 'dark' || (theme === 'auto' && media.matches)
  document.documentElement.classList.toggle('theme-dark', dark)
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
  listeners.forEach((notify) => notify())
}
apply()
media.addEventListener('change', apply)

export function setTheme(next: Theme) {
  theme = next
  localStorage.setItem(KEY, theme)
  apply()
}

const toggle = () => setTheme(dark ? 'light' : 'dark')

// Umgeschaltet in einem anderen Tab
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  theme = (e.newValue as Theme | null) ?? 'auto'
  apply()
})

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

/** Dunkelmodus: folgt dem System, bis man ihn selbst umschaltet. Ein Zustand für alle Schalter. */
export function useTheme() {
  return { dark: useSyncExternalStore(subscribe, () => dark), theme: useSyncExternalStore(subscribe, () => theme), toggle }
}
