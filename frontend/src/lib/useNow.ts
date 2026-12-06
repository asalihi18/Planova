import { useEffect, useState } from 'react'

/** Aktuelle Zeit, jede Minute neu — damit „heute“ und „überfällig“ auch über Mitternacht stimmen. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}
