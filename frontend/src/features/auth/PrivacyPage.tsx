import { useAuth } from '../../auth/useAuth'
import { AuthLayout } from './AuthLayout'

/** Entwurf — vor dem Veröffentlichen rechtlich prüfen und Verantwortliche/n ergänzen. */
export function PrivacyPage() {
  const { session } = useAuth()
  return (
    <AuthLayout back={{ to: session ? '/einstellungen' : '/registrieren', label: 'Zurück' }}>
      <article className="auth-head left prose">
        <h1>Datenschutz</h1>
        <p className="meta">Entwurf · Stand Dezember 2026</p>
        <h2>Welche Daten?</h2>
        <p>E-Mail-Adresse, Vorname und alles, was du in Planova einträgst (Aufgaben, Kurse, Termine, Notizen samt Bildern, Routinen, Lernzeiten).</p>
        <h2>Wo?</h2>
        <p>Bei Supabase in einem Rechenzentrum in der EU (Irland). Passwörter werden nur verschlüsselt (gehasht) gespeichert.</p>
        <h2>Wofür?</h2>
        <p>Ausschließlich, um dir die App bereitzustellen. Keine Werbung, keine Weitergabe, kein Tracking. Schriften werden lokal ausgeliefert.</p>
        <h2>Mitnehmen und löschen</h2>
        <p>In den Einstellungen kannst du alle deine Daten herunterladen und dein Konto löschen. Dabei werden alle zugehörigen Daten sofort mitgelöscht.</p>
      </article>
    </AuthLayout>
  )
}
