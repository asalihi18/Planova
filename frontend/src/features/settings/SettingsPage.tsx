import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { download } from '../../api/client'
import { useMe, useUpdateMe } from '../../api/queries'
import { useAuth } from '../../auth/useAuth'
import { Icon, type IconName } from '../../components/Icon'
import { setTheme, type Theme, useTheme } from '../../lib/theme'
import { dayKey } from '../calendar/model'
import { SettingsDialog } from '../focus/SettingsDialog'
import { useFocus } from '../focus/useFocus'
import { DeleteDialog, EmailDialog, PasswordDialog } from './AccountDialogs'
import { GOALS, PERSON } from './fields'
import { ProfileCard } from './ProfileCard'

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
  { value: 'auto', label: 'Auto' },
]

type Open = 'timer' | 'email' | 'password' | 'delete'

export function SettingsPage() {
  const me = useMe()
  const { session, signOut, signOutEverywhere } = useAuth()
  const { theme } = useTheme()
  const { settings } = useFocus()
  const [open, setOpen] = useState<Open | null>(null)
  const [busy, setBusy] = useState<'json' | 'csv' | 'everywhere' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  const user = session?.user
  const email = user?.email ?? ''
  const close = () => setOpen(null)
  const done = (message: string) => {
    close()
    setToast(message)
  }

  const run = async (what: 'json' | 'csv' | 'everywhere', action: () => Promise<void>, failed: string) => {
    setBusy(what)
    setError(null)
    try {
      await action()
    } catch {
      setError(failed)
    }
    setBusy(null)
  }
  const save = (format: 'json' | 'csv') =>
    run(format, () => download('/me/export', { format }, `planova-export-${dayKey(new Date())}.${format === 'csv' ? 'zip' : 'json'}`),
      'Der Export hat nicht geklappt. Bitte versuche es noch einmal.')

  return (
    <main className="main">
      <div className="top">
        <div>
          <div className="eyebrow">{email}</div>
          <h1>Einstellungen</h1>
        </div>
      </div>

      {error && <div className="banner-note" role="alert"><Icon name="alert" />{error}</div>}

      <div className="set-cols">
        <div className="set-col">
          {me.isError ? (
            <div className="banner-note" role="alert">
              <Icon name="wifi-off" /><span><b>Dein Profil konnte nicht geladen werden.</b> {me.error.message}.</span>
              <button className="btn btn-ghost" onClick={() => me.refetch()}>Erneut versuchen</button>
            </div>
          ) : me.data ? (
            <>
              <ProfileCard title="Profil" fields={PERSON} profile={me.data} onSaved={() => setToast('Profil gespeichert')} />
              <ProfileCard title="Ziele" fields={GOALS} profile={me.data} onSaved={() => setToast('Ziele gespeichert')} />
            </>
          ) : (
            <div className="card pad" aria-busy="true"><span className="skeleton" style={{ display: 'block', height: 220 }} /></div>
          )}
        </div>

        <div className="set-col">
          <Section title="App">
            <Row icon="moon" label="Design" sub="Gilt für dieses Gerät">
              <div className="seg" role="group" aria-label="Design">
                {THEMES.map((t) => <button key={t.value} aria-pressed={theme === t.value} onClick={() => setTheme(t.value)}>{t.label}</button>)}
              </div>
            </Row>
            <Row icon="play" label="Fokus-Timer" sub={`${settings.focus} Min Fokus, ${settings.short} Min Pause`}>
              <button className="btn btn-ghost" onClick={() => setOpen('timer')} aria-label="Fokus-Timer einstellen">Ändern</button>
            </Row>
            {me.data && <TimezoneRow zone={me.data.timezone} onSaved={() => setToast('Zeitzone gespeichert')} />}
          </Section>

          <Section title="Konto">
            <Row icon="mail" label="E-Mail" sub={user?.new_email ? `${email} · ${user.new_email} noch nicht bestätigt` : email}>
              <button className="btn btn-ghost" onClick={() => setOpen('email')} aria-label="E-Mail ändern">Ändern</button>
            </Row>
            <Row icon="lock" label="Passwort">
              <button className="btn btn-ghost" onClick={() => setOpen('password')} aria-label="Passwort ändern">Ändern</button>
            </Row>
            <Row icon="logout" label="Abmelden" sub="Überall: auch auf deinen anderen Geräten">
              <button className="btn btn-ghost" disabled={busy !== null} aria-label="Auf allen Geräten abmelden"
                onClick={() => run('everywhere', signOutEverywhere, 'Das Abmelden auf allen Geräten hat nicht geklappt. Bitte versuche es noch einmal.')}>Überall</button>
              <button className="btn btn-ghost" onClick={signOut} aria-label="Auf diesem Gerät abmelden">Hier</button>
            </Row>
          </Section>

          <Section title="Deine Daten">
            <Row icon="download" label="Herunterladen" sub="JSON vollständig, CSV für Excel">
              <button className="btn btn-ghost" disabled={busy !== null} onClick={() => save('json')}>JSON</button>
              <button className="btn btn-ghost" disabled={busy !== null} onClick={() => save('csv')}>CSV</button>
            </Row>
            <Row icon="eye" label="Datenschutz">
              <Link className="btn btn-ghost" to="/datenschutz">Ansehen</Link>
            </Row>
            <Row icon="trash" label="Konto löschen" sub="Mit allen Daten, endgültig">
              <button className="btn btn-ghost set-danger" onClick={() => setOpen('delete')}>Löschen …</button>
            </Row>
          </Section>
        </div>
      </div>

      {open === 'timer' && <SettingsDialog onClose={close} />}
      {open === 'email' && <EmailDialog email={email} onClose={close} onDone={done} />}
      {open === 'password' && <PasswordDialog email={email} onClose={close} onDone={done} />}
      {open === 'delete' && user && <DeleteDialog email={email} uid={user.id} onClose={close} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card pad set-rows" aria-label={title}>
      <h2 className="h-card">{title}</h2>
      {children}
    </section>
  )
}

function Row({ icon, label, sub, children }: { icon: IconName; label: string; sub?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <Icon name={icon} />
      <div className="t"><b>{label}</b>{sub && <span className="meta">{sub}</span>}</div>
      <div className="acts">{children}</div>
    </div>
  )
}

const zoneName = (z: string) => z.replaceAll('_', ' ')

/** Die Zeitzone bestimmt, wann für Planova ein neuer Tag beginnt. */
function TimezoneRow({ zone, onSaved }: { zone: string; onSaved: () => void }) {
  const save = useUpdateMe()
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone
  const zones = useMemo(() => [...new Set([zone, device, ...Intl.supportedValuesOf('timeZone')])].sort(), [zone, device])
  const change = (timezone: string) => save.mutate({ timezone }, { onSuccess: onSaved })
  return (
    <>
      <Row icon="clock" label="Zeitzone" sub="Ab wann „heute“ beginnt">
        <label className="chip select-chip">
          <span className="sr-only">Zeitzone</span>
          <select value={save.isPending ? save.variables.timezone : zone} disabled={save.isPending} onChange={(e) => change(e.target.value)}>
            {zones.map((z) => <option key={z} value={z}>{zoneName(z)}</option>)}
          </select>
          <Icon name="chev-d" />
        </label>
      </Row>
      {device !== zone && !save.isPending && (
        <p className="meta set-hint">Dein Gerät steht auf {zoneName(device)}. <button className="link" onClick={() => change(device)}>Übernehmen</button></p>
      )}
      {save.isError && <p className="meta err-line" role="alert">{Object.values((save.error as { fields?: Record<string, string> }).fields ?? {})[0] ?? save.error.message}</p>}
    </>
  )
}
