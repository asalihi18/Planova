import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useMemo, useState } from 'react'

import { forgetUploads } from '../api/images'
import { supabase } from '../lib/supabase'
import { AuthContext, type AuthState } from './useAuth'


export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      setLoading(false)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'USER_UPDATED') setRecovery(false)
      // Beim Ab- oder Kontowechsel keine fremden Daten im Speicher lassen
      if (event === 'SIGNED_OUT') {
        queryClient.clear()
        forgetUploads()
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [queryClient])

  const value = useMemo<AuthState>(
    () => ({
      session,
      loading,
      recovery,
      signOut: async () => {
        await supabase.auth.signOut({ scope: 'local' })
        queryClient.clear()
      },
      signOutEverywhere: async () => {
        const { error } = await supabase.auth.signOut({ scope: 'global' })
        if (error) throw error
        queryClient.clear()
      },
    }),
    [session, loading, recovery, queryClient],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
