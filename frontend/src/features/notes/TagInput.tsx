import { type KeyboardEvent, useState } from 'react'

import { useNoteTags } from '../../api/notes'
import { Icon } from '../../components/Icon'
import { cleanTag } from './format'

/** Tags einer Notiz: Klick filtert die Liste, × entfernt, Enter oder Komma fügt hinzu. */
export function TagInput({ tags, onChange, onOpen }: { tags: string[]; onChange: (tags: string[]) => void; onOpen: (tag: string) => void }) {
  const [draft, setDraft] = useState('')
  const { data: known } = useNoteTags()

  const add = () => {
    const tag = cleanTag(draft)
    setDraft('')
    if (tag && !tags.includes(tag)) onChange([...tags, tag])
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && !draft && tags.length) onChange(tags.slice(0, -1))
    else if (e.key === 'Escape') setDraft('')
  }

  return (
    <>
      {tags.map((t) => (
        <span key={t} className="tagp">
          <button type="button" onClick={() => onOpen(t)} title={`Alle Notizen mit #${t}`}>#{t}</button>
          <button type="button" className="rm" onClick={() => onChange(tags.filter((x) => x !== t))} aria-label={`Tag ${t} entfernen`}><Icon name="x" /></button>
        </span>
      ))}
      {tags.length < 20 && (
        <>
          <label htmlFor="note-tag" className="sr-only">Tag hinzufügen</label>
          <input id="note-tag" className="tag-new" placeholder="+ Tag" list="note-tags" maxLength={50} autoComplete="off"
            value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onBlur={add} />
          <datalist id="note-tags">
            {known?.filter((t) => !tags.includes(t.name)).map((t) => <option key={t.name} value={t.name} />)}
          </datalist>
        </>
      )}
    </>
  )
}
