import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { ApiError } from '../../api/client'
import { STUDY_TIME_KEY, saveStretch } from '../../api/focus'
import { keys } from '../../api/queries'
import { chime, notify, prepareSound } from '../../lib/alert'
import { focusStorage } from './storage'
import * as T from './timer'
import { FocusContext, type FocusState, useRemaining } from './useFocus'

const RETRY = 60_000

/** Hält den Timer für die ganze App. `uid` als key verwenden, damit Konten getrennt bleiben. */
export function FocusProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const store = useMemo(() => focusStorage(uid), [uid])
  const qc = useQueryClient()
  const [timer, setTimer] = useState(store.timer)
  const [settings, setSettings] = useState(store.settings)
  const [waiting, setWaiting] = useState(() => store.queue().length)
  const [toast, setToast] = useState<string | null>(null)
  const alive = useRef(false)
  const sending = useRef(false)

  // ---------- Gelernte Zeit speichern; ohne Netz später noch einmal ----------

  const flush = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    let saved = false
    try {
      for (let s = store.queue()[0]; s && alive.current; s = store.queue()[0]) {
        try {
          await saveStretch(s)
        } catch (err) {
          if (!(err instanceof ApiError) || err.status !== 422) break
          // Kurs, Aufgabe oder Lernblock inzwischen gelöscht: die Zeit trotzdem behalten
          const plain = { ...s, course_id: null, study_block_id: null, task_id: null }
          const kept = await saveStretch(plain).then(() => true, (e) => e instanceof ApiError && e.status === 422)
          if (!kept) break
        }
        store.dequeue(s)
        saved = true
      }
    } finally {
      sending.current = false
    }
    if (!alive.current) return
    setWaiting(store.queue().length)
    if (saved) {
      void qc.invalidateQueries({ queryKey: STUDY_TIME_KEY })
      void qc.invalidateQueries({ queryKey: keys.tasks })
    }
  }, [store, qc])

  useEffect(() => {
    alive.current = true
    void flush()
    const retry = () => void flush()
    window.addEventListener('online', retry)
    return () => {
      alive.current = false
      window.removeEventListener('online', retry)
    }
  }, [flush])

  useEffect(() => {
    if (!waiting) return
    const id = window.setInterval(() => void flush(), RETRY)
    return () => window.clearInterval(id)
  }, [waiting, flush])

  // ---------- Timer ändern: immer vom gespeicherten Stand aus, ein anderer Tab könnte weiter sein ----------

  const apply = useCallback(
    (step: T.Step) => {
      store.saveTimer(step.timer)
      setTimer(step.timer)
      if (!step.stretch) return
      store.enqueue(step.stretch)
      setWaiting(store.queue().length)
      void flush()
    },
    [store, flush],
  )

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!store.owns(e.key)) return
      setTimer(store.timer())
      setSettings(store.settings())
      setWaiting(store.queue().length)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [store])

  // ---------- Ende einer Phase ----------

  const finish = useCallback(() => {
    const current = store.timer()
    const s = store.settings()
    const step = current && T.advance(current, s, Date.now())
    if (!step) {
      setTimer(current)       // anderer Tab war schneller
      return
    }
    apply(step)
    const after = step.timer!
    const text =
      after.phase === 'focus'
        ? { title: 'Pause vorbei', body: after.since === null ? 'Bereit für die nächste Runde?' : 'Weiter geht’s mit Fokus.' }
        : { title: 'Fokus geschafft', body: `${s[after.phase]} Minuten Pause.` }
    setToast(`${text.title}. ${text.body}`)
    if (s.sound) chime(after.phase !== 'focus')
    if (s.notify) notify(text.title, text.body, 'focus')
  }, [store, apply])

  useEffect(() => {
    const end = timer && T.endsAt(timer)
    if (end === null) return
    const worker = new Worker(new URL('./alarm.worker.ts', import.meta.url), { type: 'module' })
    // Nach dem Aufwachen des Geräts kann der Wecker zu spät dran sein
    const check = () => {
      if (Date.now() >= end) finish()
      else worker.postMessage(end - Date.now())
    }
    worker.onmessage = check
    document.addEventListener('visibilitychange', check)
    worker.postMessage(Math.max(0, end - Date.now()))
    return () => {
      worker.terminate()
      document.removeEventListener('visibilitychange', check)
    }
  }, [timer, finish])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 6000)
    return () => window.clearTimeout(id)
  }, [toast])

  // ---------- Aktionen ----------

  const value = useMemo<FocusState>(() => {
    const act = (change: (t: T.Timer, s: T.FocusSettings, now: number) => T.Step) => {
      const current = store.timer()
      if (current) apply(change(current, store.settings(), Date.now()))
      else setTimer(null)
    }
    return {
      timer,
      settings,
      waiting,
      start: (target, rounds) => {
        prepareSound()
        apply(T.startFor(store.timer(), target, store.settings(), Date.now(), rounds))
      },
      pause: () => act((t, _, now) => T.pause(t, now)),
      resume: () => {
        prepareSound()
        act((t, _, now) => T.resume(t, now))
      },
      skip: () => act(T.skip),
      reset: () => act(T.reset),
      stop: () => act((t, _, now) => T.stop(t, now)),
      retarget: (target) => act((t, _, now) => T.retarget(t, target, now)),
      saveSettings: (s) => {
        const before = store.settings()
        store.saveSettings(s)
        setSettings(s)
        act((t) => ({ timer: T.applySettings(t, s, before), stretch: null }))
      },
    }
  }, [timer, settings, waiting, store, apply])

  return (
    <FocusContext value={value}>
      {children}
      <TabTitle timer={timer} />
      {toast && <div className="toast" role="status"><span>{toast}</span></div>}
    </FocusContext>
  )
}

/** Restzeit im Titel des Browser-Tabs */
function TabTitle({ timer }: { timer: T.Timer | null }) {
  const left = T.clock(useRemaining(timer))
  const text = timer?.since ? `${left} · ${timer.phase === 'focus' ? 'Fokus' : 'Pause'}` : null
  useEffect(() => {
    if (!text) return
    document.title = text
    return () => {
      document.title = 'Planova'
    }
  }, [text])
  return null
}
