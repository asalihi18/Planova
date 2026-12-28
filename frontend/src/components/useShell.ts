import { useHabits } from '../api/habits'
import { useMe, useTaskCounts } from '../api/queries'
import { useAuth } from '../auth/useAuth'

/** Zahlen an den Menüpunkten, für Seitenleiste und Tab-Leiste */
export function useBadges(): Record<string, { n: number; label: string }> {
  const { data: counts } = useTaskCounts()
  const { data: habits } = useHabits()
  const today = counts?.today ?? 0
  const open = habits?.habits.filter((h) => h.due_today && !h.done_today).length ?? 0
  return {
    '/aufgaben': { n: today, label: `${today} heute fällig` },
    '/routinen': { n: open, label: `${open} heute offen` },
  }
}

export function useAccount() {
  const { data: me } = useMe()
  const { session, signOut } = useAuth()
  const email = session?.user.email
  const name = me?.display_name || email?.split('@')[0] || ' '
  const study = [me?.study_program, me?.semester_no ? `${me.semester_no}. Semester` : null].filter(Boolean).join(' · ')
  return { name, initial: name.charAt(0).toUpperCase(), sub: study || email, signOut }
}
