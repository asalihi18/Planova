import { type FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { Icon } from '../../components/Icon'
import { supabase } from '../../lib/supabase'
import { AuthLayout, Field, Sent } from './AuthLayout'
import { authMessage, isEmail } from './messages'
import { PasswordInput } from './PasswordInput'

export function LoginPage() {
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})
  const [pending, setPending] = useState<'password' | 'link' | null>(null)
  const [linkSent, setLinkSent] = useState(false)

  const signIn = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (!isEmail(email)) next.email = 'Bitte gib eine gültige E-Mail-Adresse ein.'
    if (!password) next.password = 'Bitte gib dein Passwort ein.'
    setErrors(next)
    if (next.email || next.password) return

    setPending('password')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setPending(null)
    if (error) setErrors({ form: authMessage(error) })
    // Bei Erfolg leitet <GuestOnly> automatisch weiter
  }

  const sendLink = async () => {
    if (!isEmail(email)) {
      setErrors({ email: 'Gib zuerst deine E-Mail-Adresse ein.' })
      document.getElementById('login-email')?.focus()
      return
    }
    setPending('link')
    const weiter = params.get('weiter') ?? '/heute'
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}${weiter}` },
    })
    setPending(null)
    if (error) setErrors({ form: authMessage(error) })
    else setLinkSent(true)
  }

  if (linkSent) {
    return (
      <AuthLayout>
        <Sent title="Schau in dein Postfach" onBack={() => setLinkSent(false)}>
          Wir haben einen Anmelde-Link an <b>{email.trim()}</b> geschickt. Öffne ihn in diesem Browser.
        </Sent>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <div className="auth-head">
        <h1>Willkommen zurück</h1>
        <p className="meta">Melde dich an, um deinen Tag zu planen.</p>
      </div>

      {params.has('geloescht') && (
        <div className="banner-note soft" role="status"><Icon name="check" />Dein Konto und alle Daten wurden gelöscht.</div>
      )}
      <form className="auth-form" onSubmit={signIn} noValidate>
        {errors.form && <div className="banner-note" role="alert"><Icon name="alert" />{errors.form}</div>}

        <Field id="login-email" label="E-Mail" error={errors.email}>
          <div className="box">
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              autoFocus
              value={email}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'login-email-err' : undefined}
              onChange={(e) => (setEmail(e.target.value), setErrors((x) => ({ ...x, email: undefined })))}
            />
          </div>
        </Field>

        <Field id="login-password" label="Passwort" error={errors.password}>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            value={password}
            aria-invalid={!!errors.password}
            onChange={(e) => (setPassword(e.target.value), setErrors((x) => ({ ...x, password: undefined })))}
          />
        </Field>
        <Link to="/passwort-vergessen" className="link right">Passwort vergessen?</Link>

        <button className="btn btn-primary full" disabled={!!pending}>
          {pending === 'password' ? 'Melde an …' : 'Anmelden'}
        </button>
        <div className="or"><i />oder<i /></div>
        <button type="button" className="btn btn-ghost full" onClick={sendLink} disabled={!!pending}>
          <Icon name="mail" />
          {pending === 'link' ? 'Sende Link …' : 'Per E-Mail-Link anmelden'}
        </button>
      </form>

      <p className="auth-foot meta">Noch kein Konto? <Link to="/registrieren" className="link">Registrieren</Link></p>
    </AuthLayout>
  )
}
