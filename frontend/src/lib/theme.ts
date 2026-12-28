import { useSyncExternalStore } from 'react'

type Theme = 'light' | 'dark' | 'auto'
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

function toggle() {
  theme = dark ? 'light' : 'dark'
  localStorage.setItem(KEY, theme)
  apply()
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

/** Dunkelmodus: folgt dem System, bis man ihn selbst umschaltet. Ein Zustand für alle Schalter. */
export function useTheme() {
  return { dark: useSyncExternalStore(subscribe, () => dark), toggle }
}
