/** Timer, Einstellungen und noch nicht gespeicherte Lernzeit liegen im Browser, getrennt nach Konto. */
import { DEFAULT_SETTINGS, type FocusSettings, type Stretch, type Timer } from './timer'

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, JSON.stringify(value))
}

const prefixOf = (uid: string) => `planova-focus:${uid}`

/** Nach dem Löschen des Kontos nichts im Browser zurücklassen */
export function forgetFocus(uid: string) {
  Object.keys(localStorage).filter((k) => k.startsWith(prefixOf(uid))).forEach((k) => localStorage.removeItem(k))
}

export function focusStorage(uid: string) {
  const prefix = prefixOf(uid)
  const timerKey = `${prefix}:timer`
  const settingsKey = `${prefix}:settings`
  const queueKey = `${prefix}:queue`
  const queue = () => read<Stretch[]>(queueKey) ?? []
  return {
    owns: (key: string | null) => key === null || key.startsWith(prefix),
    timer: () => read<Timer>(timerKey),
    saveTimer: (t: Timer | null) => write(timerKey, t),
    settings: (): FocusSettings => ({ ...DEFAULT_SETTINGS, ...read<Partial<FocusSettings>>(settingsKey) }),
    saveSettings: (s: FocusSettings) => write(settingsKey, s),
    queue,
    enqueue: (s: Stretch) => write(queueKey, [...queue(), s]),
    dequeue: (s: Stretch) => {
      const rest = queue().filter((x) => x.started_at !== s.started_at)
      write(queueKey, rest.length ? rest : null)
    },
  }
}

export type FocusStorage = ReturnType<typeof focusStorage>
