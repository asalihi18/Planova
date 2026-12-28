import type { IconName } from './Icon'

/** Hauptseiten, für Seitenleiste und Suche */
export const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/heute', label: 'Heute', icon: 'home' },
  { to: '/aufgaben', label: 'Aufgaben', icon: 'tasks' },
  { to: '/kalender', label: 'Kalender', icon: 'cal' },
  { to: '/lernen', label: 'Lernen', icon: 'learn' },
  { to: '/notizen', label: 'Notizen', icon: 'notes' },
  { to: '/routinen', label: 'Routinen', icon: 'flame' },
]

/** Erreichbar über das Profil; in der Suche steht die Seite bei den anderen. */
export const SETTINGS = { to: '/einstellungen', label: 'Einstellungen', icon: 'sliders' } as const
