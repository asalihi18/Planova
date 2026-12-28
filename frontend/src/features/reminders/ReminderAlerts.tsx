import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import type { Reminder } from '../../api/reminders'
import { Icon } from '../../components/Icon'
import { notify } from '../../lib/alert'
import { KIND_ICON, reminderHref, reminderKey, reminderText } from './format'
import { claim, wantsNotifications } from './storage'

/** Was länger her ist (App war zu, Gerät schlief), steht nur in der Glocke. */
const FRESH = 5 * 60_000
const SHOW = 15_000

/** Meldet Erinnerungen in dem Moment, in dem sie fällig werden: in der App oder als Benachrichtigung. */
export function ReminderAlerts({ uid, due, seenAt }: { uid: string; due: Reminder[]; seenAt: number }) {
  const [shown, setShown] = useState<{ items: Reminder[]; at: number } | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const now = Date.now()
    const fresh = due.filter((r) => now - new Date(r.remind_at).getTime() < FRESH && claim(uid, reminderKey(r)))
    if (!fresh.length) return
    if (wantsNotifications(uid)) {
      fresh.forEach((r) => notify(r.title, reminderText(r, now), reminderKey(r), () => navigate(reminderHref(r))))
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reaktion auf die Uhr, nicht auf Props
    setShown({ items: fresh, at: now })
  }, [due, uid, navigate])

  // Erst ausblenden, wenn die Seite wirklich zu sehen war
  useEffect(() => {
    if (!shown) return
    let id = 0
    const start = () => {
      window.clearTimeout(id)
      if (!document.hidden) id = window.setTimeout(() => setShown(null), SHOW)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', start)
    }
  }, [shown])

  // Inzwischen Erledigtes oder in der Glocke Gesehenes nicht mehr zeigen
  const keys = new Set(due.filter((r) => new Date(r.remind_at).getTime() > seenAt).map(reminderKey))
  const items = shown?.items.filter((r) => keys.has(reminderKey(r))) ?? []
  return (
    <div className="rem-alerts" role="status">
      {items.map((r) => (
        <div key={reminderKey(r)} className="rem-alert">
          <Link to={reminderHref(r)} onClick={() => setShown(null)}>
            <Icon name={KIND_ICON[r.kind]} />
            <span className="t"><b>{r.title}</b><span>{reminderText(r, shown!.at)}</span></span>
          </Link>
          <button onClick={() => setShown((s) => s && { ...s, items: s.items.filter((x) => x !== r) })} aria-label="Hinweis schließen"><Icon name="x" size={16} /></button>
        </div>
      ))}
    </div>
  )
}
