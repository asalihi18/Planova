import { useEffect, useMemo, useState } from 'react'

import { type Reminder, useReminderList } from '../../api/reminders'

export interface ReminderState {
  /** fällig, neueste zuerst */
  due: Reminder[]
  /** kommen in den nächsten 24 Stunden */
  next: Reminder[]
  unread: number
  now: number
  today: string | undefined
  seenAt: number
  isPending: boolean
  isError: boolean
}

const ms = (iso: string) => new Date(iso).getTime()

/** Teilt die Erinnerungen nach der Uhrzeit auf und rechnet genau dann neu, wenn die nächste fällig wird. */
export function useReminders(): ReminderState {
  const { data, isPending, isError } = useReminderList()
  const [now, setNow] = useState(() => Date.now())
  const items = data?.items

  useEffect(() => {
    const tick = () => setNow(Date.now())
    const upcoming = items?.map((r) => ms(r.remind_at)).find((t) => t > Date.now())
    const wait = Math.min(60_000, upcoming === undefined ? 60_000 : upcoming - Date.now() + 20)
    const id = window.setTimeout(tick, wait)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [items, now])

  return useMemo(() => {
    const valid = (items ?? []).filter((r) => !r.until || ms(r.until) > now)
    const due = valid.filter((r) => ms(r.remind_at) <= now).reverse()
    const seenAt = data?.seen_at ? ms(data.seen_at) : 0
    return {
      due,
      next: valid.filter((r) => ms(r.remind_at) > now),
      unread: due.filter((r) => ms(r.remind_at) > seenAt).length,
      now, today: data?.today, seenAt, isPending, isError,
    }
  }, [items, data, now, isPending, isError])
}
