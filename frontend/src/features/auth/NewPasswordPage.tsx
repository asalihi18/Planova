import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { useAuth } from '../../auth/useAuth'
import { Icon } from '../../components/Icon'
import { supabase } from '../../lib/supabase'
import { AuthLayout, Field } from './AuthLayout'
import { authMessage, passwordOk } from './messages'
import { PasswordInput } from './PasswordInput'

/** Ziel des „Passwort zurücksetzen“-Links ; angemeldet ändert man es in den Einstellungen. */
export function NewPasswordPage() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [pending, setPending] = useState(false)

  if (loading) return null

  if (!session) {
    return (
      <AuthLayout back={{ to: '/anmelden', label: 'Anmelden' }}>
        <div className="auth-head left">
          <h1>Link abgelaufen</h1>
          <p className="meta">Der Link ist nicht mehr gültig oder wurde schon benutzt.</p>
        </div>
        <Link to="/passwort-vergessen" className="btn btn-primary full">Neuen Link anfordern</Link>
      </AuthLayout>
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!passwordOk(password)) return setError('Mindestens 8 Zeichen und eine Zahl.')
    setPending(true)
    const { error: err } = await supabase.auth.updateUser({ password })
    setPending(false)
    if (err) return setFormError(authMessage(err))
    navigate('/heute', { replace: true })
  }

  return (
    <AuthLayout>
      <div className="auth-head">
        <h1>Neues Passwort</h1>
        <p className="meta">Für {session.user.email}</p>
      </div>
      <form className="auth-form" onSubmit={submit} noValidate>
        {formError && <div className="banner-note" role="alert"><Icon name="alert" />{formError}</div>}
        <Field id="np-password" label="Neues Passwort" error={error}
          hint={!error && <span className="meta">Mindestens 8 Zeichen und eine Zahl.</span>}>
          <PasswordInput id="np-password" meter autoFocus autoComplete="new-password" value={password}
            aria-invalid={!!error} onChange={(e) => (setPassword(e.target.value), setError(undefined))} />
        </Field>
        <button className="btn btn-primary full" disabled={pending}>{pending ? 'Speichert …' : 'Passwort speichern'}</button>
      </form>
    </AuthLayout>
  )
}
