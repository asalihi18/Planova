import { useState } from 'react'

import { useUpdateMe } from '../../api/queries'
import type { Profile, ProfileInput } from '../../api/types'
import { Icon } from '../../components/Icon'
import { askToNotify, canNotify } from '../../lib/alert'
import { DEADLINE_REMINDERS, EVENT_REMINDERS, HABIT_REMINDERS } from '../../lib/labels'
import { setNotifications, wantsNotifications } from '../reminders/storage'
import { Row, Section } from './Row'

interface Option { value: string; label: string }

export function ReminderSection({ profile, uid, onSaved }: { profile: Profile; uid: string; onSaved: () => void }) {
  const save = useUpdateMe()
  const [system, setSystem] = useState(() => wantsNotifications(uid) && canNotify() && Notification.permission === 'granted')
  const [blocked, setBlocked] = useState(false)
  const now = save.isPending ? { ...profile, ...save.variables } : profile        // sofort zeigen, was gewählt wurde
  const change = (input: ProfileInput) => save.mutate(input, { onSuccess: onSaved })
  const number = (v: string) => (v === '' ? null : Number(v))

  const toggleSystem = async () => {
    const on = !system && (await askToNotify())
    setBlocked(!system && !on)
    setNotifications(uid, on)
    setSystem(on)
  }

  return (
    <Section title="Erinnerungen">
      <Row icon="cal" label="Termine" sub="Auch Lernblöcke">
        <Choice label="Termine" options={EVENT_REMINDERS} value={now.notify_events_minutes?.toString() ?? ''} disabled={save.isPending}
          onChange={(v) => change({ notify_events_minutes: number(v) })} />
      </Row>
      <Row icon="tasks" label="Fristen" sub="Um 9:00 Uhr">
        <Choice label="Fristen" options={DEADLINE_REMINDERS} value={now.notify_deadlines_days?.toString() ?? ''} disabled={save.isPending}
          onChange={(v) => change({ notify_deadlines_days: number(v) })} />
      </Row>
      <Row icon="flame" label="Routinen" sub="Eigene Uhrzeit einer Routine geht vor">
        <Choice label="Routinen" options={HABIT_REMINDERS} value={now.notify_habits_at?.slice(0, 5) ?? ''} disabled={save.isPending}
          onChange={(v) => change({ notify_habits_at: v || null })} />
      </Row>
      {canNotify() && (
        <Row icon="bell" label="Mitteilungen auf diesem Gerät" sub="Wenn Planova in einem anderen Tab offen ist">
          <button className="mode" role="switch" aria-checked={system} aria-label="Mitteilungen auf diesem Gerät" onClick={() => void toggleSystem()}>
            <i className="switch" />
          </button>
        </Row>
      )}
      {blocked && <p className="meta err-line" role="alert">Der Browser blockiert Mitteilungen. Du kannst sie in seinen Einstellungen für diese Seite erlauben.</p>}
      {save.isError && <p className="meta err-line" role="alert">{save.error.message}</p>}
    </Section>
  )
}

function Choice({ label, options, value, disabled, onChange }: {
  label: string
  options: Option[]
  value: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  const known = options.some((o) => o.value === value)
  return (
    <label className="chip select-chip">
      <span className="sr-only">Erinnerung für {label}</span>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {!known && <option value={value}>{value}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Icon name="chev-d" />
    </label>
  )
}
