import { useState } from 'react'
import { Link } from 'react-router'

import { type LinkKind, type LinkTarget, type Note, useLinkTargets, useNoteLinks } from '../../api/notes'
import { Icon } from '../../components/Icon'
import { LINK_META, linkHref, linkWhen } from './format'

/** Verknüpfte Aufgaben, Termine, Lernblöcke und Notizen. */
export function LinkedItems({ note }: { note: Note }) {
  const { add, remove } = useNoteLinks(note.id)
  const [picking, setPicking] = useState(false)
  const error = add.error ?? remove.error

  return (
    <>
      <div className="linked-h">
        <h2 className="sec-h">Verknüpft</h2>
        <button type="button" className="link" aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
          {picking ? 'Fertig' : <><Icon name="plus" />Hinzufügen</>}
        </button>
      </div>
      {picking && <Picker noteId={note.id} busy={add.isPending} onPick={(t) => add.mutate(t)} />}
      {error && <p className="meta err-line" role="alert">{error.message}</p>}
      {note.links.length > 0 ? (
        <ul className="linked">
          {note.links.map((l) => {
            const meta = LINK_META[l.kind]
            const when = linkWhen(l)
            return (
              <li key={l.id} className={`lk${l.done ? ' done' : ''}`}>
                <Link to={linkHref(l)}>
                  <Icon name={meta.icon} />
                  <span className="t"><b>{l.title}</b>{when && <span className="meta">{when}</span>}</span>
                  {meta.color && <i className="dot" style={{ background: meta.color }} />}
                </Link>
                <button type="button" className="rm" onClick={() => remove.mutate(l.id)} aria-label={`Verknüpfung mit „${l.title}“ entfernen`}><Icon name="x" /></button>
              </li>
            )
          })}
        </ul>
      ) : !picking && <p className="meta">Verbinde die Notiz mit Aufgaben, Terminen oder anderen Notizen.</p>}
    </>
  )
}

const ORDER: LinkKind[] = ['task', 'event', 'study_block', 'note']

function Picker({ noteId, busy, onPick }: { noteId: string; busy: boolean; onPick: (t: LinkTarget) => void }) {
  const [q, setQ] = useState('')
  const { data, isPending } = useLinkTargets(noteId, q.trim())
  return (
    <div className="card picker">
      <label htmlFor="link-search" className="sr-only">Eintrag zum Verknüpfen suchen</label>
      <input id="link-search" autoFocus placeholder="Suchen …" autoComplete="off" maxLength={200} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="res">
        {ORDER.map((kind) => {
          const rows = data?.filter((t) => t.kind === kind) ?? []
          return rows.length > 0 && (
            <div key={kind}>
              <span className="sec-h">{LINK_META[kind].label}</span>
              {rows.map((t) => (
                <button key={t.target_id} type="button" disabled={busy} onClick={() => onPick(t)}>
                  <span className="n">{t.title}</span><span className="meta">{linkWhen(t)}</span>
                </button>
              ))}
            </div>
          )
        })}
        {!isPending && !data?.length && <p className="meta">Nichts gefunden.</p>}
      </div>
    </div>
  )
}
