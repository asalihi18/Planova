import { Star } from './Icon'

/** Erscheint, wenn frontend/.env.local fehlt. */
export function SetupHint() {
  return (
    <div className="auth">
      <main className="auth-card">
        <div className="auth-brand"><div className="ill"><Star size={34} /></div><b>PLANOVA</b></div>
        <div className="auth-head left">
          <h1>Fast startklar</h1>
          <p className="meta">
            Es fehlt die Verbindung zu Supabase. Lege die Datei <code>frontend/.env.local</code> an
            (Vorlage: <code>.env.example</code>) und starte <code>npm run dev</code> neu.
          </p>
        </div>
      </main>
    </div>
  )
}
