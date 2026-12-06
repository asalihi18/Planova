import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { Icon, Star } from '../../components/Icon'

export function AuthLayout({ children, back }: { children: ReactNode; back?: { to: string; label: string } }) {
  return (
    <div className="auth">
      <main className="auth-card">
        {back ? (
          <Link to={back.to} className="back"><Icon name="chev-l" />{back.label}</Link>
        ) : (
          <div className="auth-brand">
            <div className="ill"><Star size={34} /></div>
            <b>PLANOVA</b>
          </div>
        )}
        {children}
      </main>
    </div>
  )
}

export function Field({
  id, label, error, children, hint,
}: { id: string; label: string; error?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className={`fl${error ? ' err' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint}
      {error && (
        <span className="msg" id={`${id}-err`} role="alert"><Icon name="alert" />{error}</span>
      )}
    </div>
  )
}

export function Sent({ title, children, onBack }: { title: string; children: ReactNode; onBack?: () => void }) {
  return (
    <div className="auth-sent" role="status">
      <div className="ill ok"><Icon name="mail" /></div>
      <h1>{title}</h1>
      <p className="meta">{children}</p>
      {onBack && <button className="btn btn-ghost full" onClick={onBack}>Zurück</button>}
    </div>
  )
}
