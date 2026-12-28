import { type FormEvent, useEffect, useRef, useState } from 'react'

import { Icon } from '../../components/Icon'
import { askToNotify, canNotify, chime } from '../../lib/alert'
import type { FocusSettings } from './timer'
import { useFocus } from './useFocus'

const NUMBERS = [
  { key: 'focus', label: 'Fokus', unit: 'Min', min: 5, max: 90 },
  { key: 'short', label: 'Kurze Pause', unit: 'Min', min: 1, max: 30 },
  { key: 'long', label: 'Lange Pause', unit: 'Min', min: 5, max: 60 },
  { key: 'rounds', label: 'Runden bis zur langen Pause', unit: '', min: 1, max: 8 },
] as const

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { settings, saveSettings } = useFocus()
  const [f, setF] = useState(settings)
  const [text, setText] = useState(() => Object.fromEntries(NUMBERS.map((n) => [n.key, String(settings[n.key])])))
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: FocusSettings = { ...f }
    const wrong: Record<string, string> = {}
    for (const n of NUMBERS) {
      const value = Number(text[n.key])
      if (!Number.isInteger(value) || value < n.min || value > n.max) wrong[n.key] = `${n.min} bis ${n.max}`
      else next[n.key] = value
    }
    setErrors(wrong)
    if (Object.keys(wrong).length) return
    saveSettings(next)
    onClose()
  }

  const toggleNotify = async () => {
    if (f.notify) return setF({ ...f, notify: false })
    const ok = await askToNotify()
    setF((x) => ({ ...x, notify: ok }))
    setErrors((x) => ({ ...x, notify: ok ? '' : 'Der Browser blockiert Benachrichtigungen. Du kannst sie in seinen Einstellungen für diese Seite erlauben.' }))
  }

  const row = (label: string, on: boolean, toggle: () => void) => (
    <button type="button" className="mode" role="switch" aria-checked={on} onClick={toggle}>
      <span>{label}</span><i className="switch" />
    </button>
  )

  return (
    <dialog ref={ref} className="modal focus-settings" aria-labelledby="focus-set-h"
      onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} noValidate>
        <div className="mh">
          <b id="focus-set-h">Timer einstellen</b>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>
        <div className="fgrid">
          {NUMBERS.map((n) => (
            <div key={n.key} className={`fl${errors[n.key] ? ' err' : ''}`}>
              <label htmlFor={`fs-${n.key}`}>{n.label}</label>
              <div className="box">
                <input id={`fs-${n.key}`} type="number" inputMode="numeric" min={n.min} max={n.max} value={text[n.key]}
                  aria-invalid={!!errors[n.key]} onChange={(e) => setText({ ...text, [n.key]: e.target.value })} />
                {n.unit && <span className="meta">{n.unit}</span>}
              </div>
              {errors[n.key] && <span className="msg" role="alert"><Icon name="alert" />{errors[n.key]}</span>}
            </div>
          ))}
        </div>
        <div className="toggles">
          {row('Nach der Pause automatisch weiter', f.autoFocus, () => setF({ ...f, autoFocus: !f.autoFocus }))}
          {row('Ton am Ende', f.sound, () => {
            if (!f.sound) chime(true)
            setF({ ...f, sound: !f.sound })
          })}
          {canNotify() && row('Benachrichtigung, wenn Planova im Hintergrund ist', f.notify, () => void toggleNotify())}
          {errors.notify && <p className="meta err-line" role="alert">{errors.notify}</p>}
        </div>
        <div className="mf">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="btn btn-primary">Speichern</button>
        </div>
      </form>
    </dialog>
  )
}
