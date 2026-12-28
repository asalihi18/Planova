import { AuthError } from '@supabase/supabase-js'

/** Fehlermeldungen von Supabase auf Deutsch. */
export function authMessage(error: unknown): string {
  if (!(error instanceof AuthError)) return 'Etwas ist schiefgelaufen. Bitte versuche es noch einmal.'
  switch (error.code) {
    case 'invalid_credentials':
      return 'E-Mail oder Passwort stimmt nicht.'
    case 'email_not_confirmed':
      return 'Bitte bestätige zuerst deine E-Mail-Adresse. Den Link findest du in deinem Postfach.'
    case 'user_already_exists':
    case 'email_exists':
      return 'Für diese E-Mail-Adresse gibt es schon ein Konto.'
    case 'weak_password':
      return 'Dieses Passwort ist zu schwach. Nimm mindestens 8 Zeichen mit einer Zahl.'
    case 'same_password':
      return 'Das neue Passwort muss sich vom alten unterscheiden.'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Zu viele Versuche. Bitte warte ein paar Minuten.'
    case 'reauthentication_needed':
      return 'Melde dich bitte einmal ab und wieder an, dann klappt die Änderung.'
    case 'otp_expired':
      return 'Der Link ist abgelaufen. Fordere bitte einen neuen an.'
    case 'otp_disabled':
    case 'signup_disabled':
      return 'Diese Anmeldung ist gerade nicht möglich.'
    case 'email_address_invalid':
      return 'Bitte gib eine gültige E-Mail-Adresse ein.'
    case 'user_not_found':
      return 'Zu dieser E-Mail-Adresse gibt es kein Konto.'
    default:
      if (error.status === 0 || error.name === 'AuthRetryableFetchError') return 'Keine Verbindung. Bist du online?'
      return error.message
  }
}

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())

/** 0–4 Balken: Länge, Zahl, Groß/klein, Sonderzeichen oder sehr lang */
export function passwordStrength(pw: string): number {
  if (!pw) return 0
  let score = 0
  if (pw.length >= 8) score++
  if (/\d/.test(pw)) score++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 14) score++
  return Math.max(1, score)
}

export const passwordOk = (pw: string) => pw.length >= 8 && /\d/.test(pw)
