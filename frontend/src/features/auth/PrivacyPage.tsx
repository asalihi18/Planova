import { AuthLayout } from './AuthLayout'

/** Entwurf — vor dem Veröffentlichen rechtlich prüfen und Verantwortliche/n ergänzen. */
export function PrivacyPage() {
  return (
    <AuthLayout back={{ to: '/registrieren', label: 'Zurück' }}>
      <article className="auth-head left prose">
        <h1>Datenschutz</h1>
        <p className="meta">Entwurf · Stand Dezember 2026</p>
        <h2>Welche Daten?</h2>
        <p>E-Mail-Adresse, Vorname und alles, was du in Planova einträgst (Aufgaben, Kurse, Termine, Notizen, Routinen, Lernzeiten).</p>
        <h2>Wo?</h2>
        <p>Bei Supabase in einem Rechenzentrum in der EU (Irland). Passwörter werden nur verschlüsselt (gehasht) gespeichert.</p>
        <h2>Wofür?</h2>
        <p>Ausschließlich, um dir die App bereitzustellen. Keine Werbung, keine Weitergabe, kein Tracking. Schriften werden lokal ausgeliefert.</p>
        <h2>Löschen</h2>
        <p>Wird dein Konto gelöscht, werden alle zugehörigen Daten automatisch mitgelöscht.</p>
      </article>
    </AuthLayout>
  )
}
