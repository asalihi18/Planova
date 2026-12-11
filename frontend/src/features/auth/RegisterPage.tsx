import { type FormEvent, useState } from 'react'
import { Link } from 'react-router'

import { Icon } from '../../components/Icon'
import { supabase } from '../../lib/supabase'
import { AuthLayout, Field, Sent } from './AuthLayout'
import { authMessage, isEmail, passwordOk } from './messages'
import { PasswordInput } from './PasswordInput'

type Errors = Partial<Record<'name' | 'email' | 'password' | 'consent' | 'form', string>>

export function RegisterPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [pending, setPending] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const clear = (key: keyof Errors) => setErrors((e) => ({ ...e, [key]: undefined, form: undefined }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Errors = {}
    if (!name.trim()) next.name = 'Wie dürfen wir dich nennen?'
    if (!isEmail(email)) next.email = 'Bitte gib eine gültige E-Mail-Adresse ein.'
    if (!passwordOk(password)) next.password = 'Mindestens 8 Zeichen und eine Zahl.'
    if (!consent) next.consent = 'Bitte stimme der Datenschutzerklärung zu.'
    setErrors(next)
    const firstError = (['name', 'email', 'password', 'consent'] as const).find((k) => next[k])
    if (firstError) {
      const ids = { name: 'reg-name', email: 'reg-email', password: 'reg-password', consent: 'reg-consent' }
      document.getElementById(ids[firstError])?.focus()
      return
    }

    setPending(true)
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { first_name: name.trim() },          // landet im Profil als Anzeigename
        emailRedirectTo: `${location.origin}/aufgaben`,
      },
    })
    setPending(false)
    if (error) return setErrors({ form: authMessage(error) })
    // Ohne Sitzung muss die E-Mail erst bestätigt werden; mit Sitzung leitet <GuestOnly> weiter
    if (!data.session) setSentTo(email.trim())
  }

  if (sentTo) {
    return (
      <AuthLayout>
        <Sent title="Fast geschafft">
          Wir haben dir eine E-Mail an <b>{sentTo}</b> geschickt. Klicke auf den Link darin, um dein Konto zu bestätigen.
          Danach bist du direkt angemeldet.
        </Sent>
        <p className="auth-foot meta">Keine E-Mail? Schau im Spam-Ordner nach. <Link to="/anmelden" className="link">Zur Anmeldung</Link></p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout back={{ to: '/anmelden', label: 'Anmelden' }}>
      <div className="auth-head left">
        <h1>Konto erstellen</h1>
        <p className="meta">Kostenlos, deine Daten bleiben in der EU.</p>
      </div>

      <form className="auth-form" onSubmit={submit} noValidate>
        {errors.form && <div className="banner-note" role="alert"><Icon name="alert" />{errors.form}</div>}

        <Field id="reg-name" label="Vorname" error={errors.name}>
          <div className="box">
            <input id="reg-name" autoComplete="given-name" autoFocus maxLength={80} value={name}
              aria-invalid={!!errors.name} aria-describedby={errors.name ? 'reg-name-err' : undefined}
              onChange={(e) => (setName(e.target.value), clear('name'))} />
          </div>
        </Field>

        <Field id="reg-email" label="E-Mail" error={errors.email}>
          <div className="box">
            <input id="reg-email" type="email" inputMode="email" autoComplete="email" value={email}
              aria-invalid={!!errors.email} aria-describedby={errors.email ? 'reg-email-err' : undefined}
              onChange={(e) => (setEmail(e.target.value), clear('email'))}
              onBlur={() => email && !isEmail(email) && setErrors((x) => ({ ...x, email: 'Bitte gib eine gültige E-Mail-Adresse ein.' }))} />
          </div>
        </Field>

        <Field id="reg-password" label="Passwort" error={errors.password}
          hint={!errors.password && <span className="meta">Mindestens 8 Zeichen und eine Zahl.</span>}>
          <PasswordInput id="reg-password" meter autoComplete="new-password" value={password}
            aria-invalid={!!errors.password} aria-describedby={errors.password ? 'reg-password-err' : undefined}
            onChange={(e) => (setPassword(e.target.value), clear('password'))} />
        </Field>

        <div className={`fl${errors.consent ? ' err' : ''}`}>
          <label className="consent">
            <input id="reg-consent" type="checkbox" checked={consent} aria-invalid={!!errors.consent}
              onChange={(e) => (setConsent(e.target.checked), clear('consent'))} />
            <span>Ich akzeptiere die <Link to="/datenschutz" className="link" target="_blank">Datenschutzerklärung</Link>.</span>
          </label>
          {errors.consent && <span className="msg" role="alert"><Icon name="alert" />{errors.consent}</span>}
        </div>

        <button className="btn btn-primary full" disabled={pending}>{pending ? 'Erstelle Konto …' : 'Konto erstellen'}</button>
        <div className="banner-note soft"><Icon name="lock" /><span>Passwörter werden verschlüsselt gespeichert. Planova sieht sie nie im Klartext.</span></div>
      </form>
    </AuthLayout>
  )
}
