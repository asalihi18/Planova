import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** Fehlt die Konfiguration, zeigt die App einen Hinweis statt abzustürzen. */
export const supabaseConfigured = !!url && !!key && key.startsWith('sb_publishable_')

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: {
    flowType: 'pkce',          // sicherer Ablauf für Links aus E-Mails
    persistSession: true,      // angemeldet bleiben
    autoRefreshToken: true,
    detectSessionInUrl: true,  // Bestätigungs- und Passwort-Links auswerten
  },
})
