import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { useCheckHabit } from '../../api/habits'
import { useToggleTask } from '../../api/queries'
import { type Reminder, useMarkSeen } from '../../api/reminders'
import { Icon } from '../../components/Icon'
import { KIND_ICON, remindLabel, reminderHref, reminderKey, reminderText } from './format'
import type { ReminderState } from './useReminders'

const NEXT = 4

/** Inhalt der Glocke. Beim Öffnen gelten alle fälligen als gesehen, bleiben hier aber noch markiert. */
export function ReminderPanel({ state, onClose }: { state: ReminderState; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [seenBefore] = useState(state.seenAt)
  const { mutate: markSeen } = useMarkSeen()
  const task = useToggleTask()
  const habit = useCheckHabit()
  const { due, next, unread, now, today } = state

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  useEffect(() => {
    if (unread) markSeen()
  }, [unread, markSeen])

  const check = (r: Reminder) => {
    if (r.kind === 'task') task.mutate({ id: r.id!, done: true })
    else habit.mutate({ id: r.id!, day: today!, done: true })
  }
  const failed = task.error ?? habit.error

  return (
    <dialog ref={ref} className="modal reminders" aria-labelledby="rem-h"
      onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mh">
        <b id="rem-h">Erinnerungen</b>
        <button className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
      </div>
      <div className="rem-body">
        {failed && <div className="banner-note" role="alert"><Icon name="alert" />{failed.message}</div>}
        {state.isError && !due.length ? (
          <div className="banner-note" role="alert"><Icon name="wifi-off" />Erinnerungen konnten nicht geladen werden.</div>
        ) : state.isPending ? (
          <span className="skeleton" style={{ display: 'block', height: 56 }} aria-busy="true" />
        ) : due.length ? (
          <ul>
            {due.map((r) => (
              <Item key={reminderKey(r)} r={r} text={reminderText(r, now)} fresh={new Date(r.remind_at).getTime() > seenBefore} onClose={onClose}>
                {r.id && (r.kind === 'task' || r.kind === 'habit') && (
                  <button className="icon-btn sm" onClick={() => check(r)} disabled={task.isPending || habit.isPending}
                    aria-label={`${r.title} erledigt`} title="Erledigt"><Icon name="check" /></button>
                )}
              </Item>
            ))}
          </ul>
        ) : (
          <p className="rem-empty"><Icon name="check" />Gerade steht nichts an.</p>
        )}
        {next.length > 0 && (
          <>
            <h3 className="eyebrow">Demnächst</h3>
            <ul>
              {next.slice(0, NEXT).map((r) => (
                <Item key={reminderKey(r)} r={r} text={reminderText(r, now)} onClose={onClose}>
                  <span className="meta tnum">{remindLabel(r, now)}</span>
                </Item>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="rem-foot"><Link className="link" to="/einstellungen" onClick={onClose}>Erinnerungen einstellen</Link></div>
    </dialog>
  )
}

function Item({ r, text, fresh, onClose, children }: { r: Reminder; text: string; fresh?: boolean; onClose: () => void; children?: ReactNode }) {
  return (
    <li>
      <Link to={reminderHref(r)} onClick={onClose}>
        <span className={`ic ${r.kind}`}><Icon name={KIND_ICON[r.kind]} size={18} /></span>
        <span className="t"><b>{r.title}{fresh && <><i className="dot" /><span className="sr-only"> (neu)</span></>}</b><span className="meta">{text}</span></span>
      </Link>
      {children}
    </li>
  )
}
