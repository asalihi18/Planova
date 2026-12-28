import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'

import { api, ApiError } from '../../api/client'
import { Icon } from '../../components/Icon'
import { supabase } from '../../lib/supabase'
import { Field } from '../auth/AuthLayout'
import { authMessage, isEmail, passwordOk } from '../auth/messages'
import { PasswordInput } from '../auth/PasswordInput'
import { forgetFocus } from '../focus/storage'
import { forgetReminders } from '../reminders/storage'

interface Props {
  email: string
  onClose: () => void
  /** schließt und zeigt einen Hinweis */
  onDone: (message: string) => void
}

function FormDialog({ title, submit, pending, danger, disabled, error, onSubmit, onClose, children }: {
  title: string
  submit: string
  pending: boolean
  danger?: boolean
  disabled?: boolean
  error?: string
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} className="modal set-dialog" aria-labelledby="set-dlg-h"
      onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form noValidate onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (!pending && !disabled) onSubmit()
      }}>
        <div className="mh">
          <b id="set-dlg-h">{title}</b>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>
        <div className="mbody">
          {error && <div className="banner-note" role="alert"><Icon name="alert" />{error}</div>}
          {children}
        </div>
        <div className="mf">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={pending || disabled}>{pending ? 'Moment …' : submit}</button>
        </div>
      </form>
    </dialog>
  )
}

export function PasswordDialog({ email, onClose, onDone }: Props) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [errors, setErrors] = useState<{ current?: string; next?: string; form?: string }>({})
  const [pending, setPending] = useState(false)

  const save = async () => {
    const wrong: typeof errors = {}
    if (!current) wrong.current = 'Bitte gib dein aktuelles Passwort ein.'
    if (!passwordOk(next)) wrong.next = 'Mindestens 8 Zeichen und eine Zahl.'
    setErrors(wrong)
    if (wrong.current || wrong.next) return
    setPending(true)
    // Erst prüfen, ob wirklich die Inhaberin oder der Inhaber am Gerät sitzt
    const check = await supabase.auth.signInWithPassword({ email, password: current })
    if (check.error) {
      setPending(false)
      return setErrors(check.error.code === 'invalid_credentials'
        ? { current: 'Das ist nicht dein aktuelles Passwort.' }
        : { form: authMessage(check.error) })
    }
    const { error } = await supabase.auth.updateUser({ password: next })
    setPending(false)
    if (error) return setErrors(error.code === 'same_password' || error.code === 'weak_password' ? { next: authMessage(error) } : { form: authMessage(error) })
    onDone('Passwort geändert')
  }

  const sendLink = async () => {
    setPending(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/passwort-neu` })
    setPending(false)
    if (error) setErrors({ form: authMessage(error) })
    else onDone('Link geschickt. Schau in dein Postfach.')
  }

  return (
    <FormDialog title="Passwort ändern" submit="Speichern" pending={pending} error={errors.form} onSubmit={save} onClose={onClose}>
      {/* für den Passwortmanager */}
      <input className="sr-only" type="email" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" />
      <Field id="pw-current" label="Aktuelles Passwort" error={errors.current}>
        <PasswordInput id="pw-current" autoComplete="current-password" autoFocus value={current} aria-invalid={!!errors.current}
          aria-describedby={errors.current ? 'pw-current-err' : undefined}
          onChange={(e) => (setCurrent(e.target.value), setErrors({ ...errors, current: undefined }))} />
      </Field>
      <button type="button" className="link right" onClick={sendLink} disabled={pending}>Vergessen? Link per E-Mail schicken</button>
      <Field id="pw-next" label="Neues Passwort" error={errors.next}
        hint={!errors.next && <span className="meta">Mindestens 8 Zeichen und eine Zahl.</span>}>
        <PasswordInput id="pw-next" meter autoComplete="new-password" value={next} aria-invalid={!!errors.next}
          aria-describedby={errors.next ? 'pw-next-err' : undefined}
          onChange={(e) => (setNext(e.target.value), setErrors({ ...errors, next: undefined }))} />
      </Field>
    </FormDialog>
  )
}

export function EmailDialog({ email, onClose, onDone }: Props) {
  const [next, setNext] = useState('')
  const [errors, setErrors] = useState<{ field?: string; form?: string }>({})
  const [pending, setPending] = useState(false)

  const save = async () => {
    const value = next.trim()
    if (!isEmail(value)) return setErrors({ field: 'Bitte gib eine gültige E-Mail-Adresse ein.' })
    if (value.toLowerCase() === email.toLowerCase()) return setErrors({ field: 'Das ist schon deine Adresse.' })
    setPending(true)
    const { error } = await supabase.auth.updateUser({ email: value }, { emailRedirectTo: `${location.origin}/einstellungen` })
    setPending(false)
    if (error) return setErrors(error.code === 'email_exists' ? { field: authMessage(error) } : { form: authMessage(error) })
    onDone('Bestätigungs-Link geschickt')
  }

  return (
    <FormDialog title="E-Mail ändern" submit="Link senden" pending={pending} error={errors.form} onSubmit={save} onClose={onClose}>
      <Field id="em-next" label="Neue E-Mail" error={errors.field}>
        <div className="box">
          <input id="em-next" type="email" inputMode="email" autoComplete="email" autoFocus value={next} aria-invalid={!!errors.field}
            aria-describedby={errors.field ? 'em-next-err' : undefined} onChange={(e) => (setNext(e.target.value), setErrors({}))} />
        </div>
      </Field>
      <p className="meta">Du bekommst einen Link zum Bestätigen, zur Sicherheit an die alte und die neue Adresse. Bis beide geöffnet sind, meldest du dich wie bisher mit <b>{email}</b> an.</p>
    </FormDialog>
  )
}

export function DeleteDialog({ email, uid, onClose }: Omit<Props, 'onDone'> & { uid: string }) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  const remove = async () => {
    setPending(true)
    try {
      await api('POST', '/me/delete', { body: { email: typed } })
    } catch (err) {
      setPending(false)
      return setError(err instanceof ApiError ? err.fields.email ?? err.message : 'Etwas ist schiefgelaufen.')
    }
    forgetFocus(uid)
    forgetReminders(uid)
    const { error: stuck } = await supabase.auth.signOut({ scope: 'local' })
    // Ohne Verbindung zum Anmeldedienst bliebe die Sitzung eines gelöschten Kontos liegen
    if (stuck) Object.keys(localStorage).filter((k) => /^sb-.*-auth-token/.test(k)).forEach((k) => localStorage.removeItem(k))
    location.replace('/anmelden?geloescht')      // neu laden, damit nichts im Speicher bleibt
  }

  return (
    <FormDialog title="Konto löschen" submit="Endgültig löschen" danger pending={pending} error={error} onSubmit={remove} onClose={onClose}
      disabled={typed.trim().toLowerCase() !== email.toLowerCase()}>
      <p className="set-text">Dein Login und alles, was du eingetragen hast, wird sofort gelöscht: Aufgaben, Termine, Kurse, Notizen, Routinen und Lernzeiten. <b>Das lässt sich nicht rückgängig machen.</b> Lade deine Daten vorher herunter, wenn du sie behalten willst.</p>
      <Field id="del-email" label={`Zur Bestätigung deine E-Mail eingeben: ${email}`}>
        <div className="box">
          <input id="del-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed}
            onChange={(e) => (setTyped(e.target.value), setError(undefined))} />
        </div>
      </Field>
    </FormDialog>
  )
}
