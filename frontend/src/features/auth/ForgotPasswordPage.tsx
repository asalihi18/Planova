import { type FormEvent, useState } from 'react'

import { Icon } from '../../components/Icon'
import { supabase } from '../../lib/supabase'
import { AuthLayout, Field, Sent } from './AuthLayout'
import { authMessage, isEmail } from './messages'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isEmail(email)) return setError('Bitte gib eine gültige E-Mail-Adresse ein.')
    setPending(true)
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${location.origin}/passwort-neu`,
    })
    setPending(false)
    if (err) setFormError(authMessage(err))
    else setSent(true)
  }

  return (
    <AuthLayout back={{ to: '/anmelden', label: 'Anmelden' }}>
      {sent ? (
        <Sent title="Schau in dein Postfach">
          Wenn es ein Konto für <b>{email.trim()}</b> gibt, bekommst du gleich einen Link, mit dem du ein neues Passwort festlegst.
        </Sent>
      ) : (
        <>
          <div className="auth-head left">
            <h1>Passwort vergessen?</h1>
            <p className="meta">Kein Problem. Wir schicken dir einen Link zum Zurücksetzen.</p>
          </div>
          <form className="auth-form" onSubmit={submit} noValidate>
            {formError && <div className="banner-note" role="alert"><Icon name="alert" />{formError}</div>}
            <Field id="fp-email" label="E-Mail" error={error}>
              <div className="box">
                <input id="fp-email" type="email" inputMode="email" autoComplete="email" autoFocus value={email}
                  aria-invalid={!!error} aria-describedby={error ? 'fp-email-err' : undefined}
                  onChange={(e) => (setEmail(e.target.value), setError(undefined))} />
              </div>
            </Field>
            <button className="btn btn-primary full" disabled={pending}>{pending ? 'Sende …' : 'Link senden'}</button>
          </form>
        </>
      )}
    </AuthLayout>
  )
}
