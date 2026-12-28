import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import type { EventCategory } from '../../api/calendar'
import { ApiError } from '../../api/client'
import { useCourses } from '../../api/courses'
import {
  type Source,
  type SourceTitle,
  useAssignTitles,
  useCreateSource,
  useDeleteSource,
  useSources,
  useSourceTitles,
  useSyncSource,
  useUpdateSource,
} from '../../api/sources'
import { Icon } from '../../components/Icon'
import { courseColor } from '../../lib/labels'
import { useNow } from '../../lib/useNow'
import { COLOR_NAME, COURSE_COLORS } from '../learn/format'
import { CATEGORY_LABEL } from './model'
import { countLabel, readIcs, statusLabel } from './sources'

type View = { name: 'list' } | { name: 'add' } | { name: 'edit'; source: Source } | { name: 'courses'; source: Source; fresh: boolean }

interface Props {
  onClose: () => void
  /** schließt und zeigt einen Hinweis */
  onDone: (message: string) => void
}

const TITLE = { list: 'Importierte Kalender', add: 'Kalender hinzufügen', edit: 'Kalender bearbeiten', courses: 'Kurse zuordnen' }

/** Importierte Kalender hinzufügen und verwalten, alles in einem Fenster */
export function SourcesDialog({ onClose, onDone }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const sources = useSources()
  const [chosen, setView] = useState<View | null>(null)
  const view: View = chosen ?? (sources.data?.length === 0 ? { name: 'add' } : { name: 'list' })
  const list = () => setView({ name: 'list' })
  const canGoBack = view.name !== 'list' && !!sources.data?.length && !(view.name === 'courses' && view.fresh)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog ref={ref} className="modal set-dialog sources" aria-labelledby="src-h"
      onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mh">
        {canGoBack && <button type="button" className="icon-btn sm" onClick={list} aria-label="Zurück"><Icon name="chev-l" /></button>}
        <b id="src-h">{TITLE[view.name]}</b>
        <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
      </div>
      {view.name === 'list' && <SourceList query={sources} onAdd={() => setView({ name: 'add' })} onEdit={(source) => setView({ name: 'edit', source })} />}
      {view.name === 'add' && (
        <SourceForm onSaved={(source) => setView({ name: 'courses', source, fresh: true })} onCancel={sources.data?.length ? list : onClose} />
      )}
      {view.name === 'edit' && (
        <SourceForm key={view.source.id} source={view.source} onSaved={list} onCancel={list} onDeleted={() => onDone(`${view.source.name} entfernt`)}
          onCourses={() => setView({ name: 'courses', source: view.source, fresh: false })} />
      )}
      {view.name === 'courses' && (
        <CourseStep source={view.source} fresh={view.fresh}
          onDone={() => (view.fresh ? onDone(`${view.source.name}: ${countLabel(view.source.upcoming)}`) : onDone('Kurse zugeordnet'))} />
      )}
    </dialog>
  )
}

// ---------- Übersicht ----------

function SourceList({ query, onAdd, onEdit }: { query: ReturnType<typeof useSources>; onAdd: () => void; onEdit: (s: Source) => void }) {
  const now = useNow()
  const sync = useSyncSource()
  return (
    <>
      <div className="mbody">
        {(query.isError || sync.isError) && <Problem text={(sync.error ?? query.error)!.message} />}
        {query.isPending && <span className="skeleton" style={{ display: 'block', height: 60 }} aria-busy="true" />}
        <ul className="src-list">
          {query.data?.map((s) => {
            const busy = sync.isPending && sync.variables.id === s.id
            return (
              <li key={s.id}>
                <i className="dot" style={{ background: courseColor(s.color) }} />
                <div className="t">
                  <b>{s.name}</b>
                  <span className="meta">{busy ? 'Wird aktualisiert …' : statusLabel(s, now)}</span>
                  {s.last_error && !busy && <span className="meta err-line"><Icon name="alert" size={14} />{s.last_error}</span>}
                </div>
                {s.kind === 'link' && (
                  <button className="icon-btn sm" disabled={sync.isPending} onClick={() => sync.mutate({ id: s.id })}
                    aria-label={`${s.name} jetzt aktualisieren`} title="Jetzt aktualisieren"><Icon name="repeat" /></button>
                )}
                <button className="icon-btn sm" onClick={() => onEdit(s)} aria-label={`${s.name} bearbeiten`} title="Bearbeiten"><Icon name="edit" /></button>
              </li>
            )
          })}
        </ul>
      </div>
      <div className="mf">
        <span className="meta hint">Links werden alle paar Stunden aktualisiert, solange Planova offen ist.</span>
        <button className="btn btn-primary" onClick={onAdd}><Icon name="plus" />Hinzufügen</button>
      </div>
    </>
  )
}

const Problem = ({ text }: { text: string }) => <div className="banner-note" role="alert"><Icon name="alert" />{text}</div>

// ---------- Hinzufügen und bearbeiten ----------

function SourceForm({ source, onSaved, onCancel, onDeleted, onCourses }: {
  source?: Source
  onSaved: (s: Source) => void
  onCancel: () => void
  onDeleted?: () => void
  onCourses?: () => void
}) {
  const { data: sources = [] } = useSources()
  const [kind, setKind] = useState<Source['kind']>(source?.kind ?? 'link')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<{ name: string; ics: string } | null>(null)
  const [name, setName] = useState(source?.name ?? '')
  const [color, setColor] = useState<string>(
    () => source?.color ?? COURSE_COLORS.toReversed().find((c) => !sources.some((s) => s.color === c)) ?? COURSE_COLORS[0],
  )
  const [category, setCategory] = useState<EventCategory>(source?.category ?? 'lecture')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const create = useCreateSource()
  const update = useUpdateSource()
  const sync = useSyncSource()
  const del = useDeleteSource()
  const pending = create.isPending || update.isPending || sync.isPending || del.isPending

  const pick = async (chosen: File | undefined) => {
    if (!chosen) return
    try {
      setFile({ name: chosen.name, ics: await readIcs(chosen) })
      setErrors({})
    } catch (err) {
      setFile(null)
      setErrors({ ics: (err as Error).message })
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!source && kind === 'link' && !url.trim()) next.url = 'Bitte den Link einfügen'
    if (!source && kind === 'file' && !file) next.ics = 'Bitte eine Datei auswählen'
    if (source && !name.trim()) next.name = 'Bitte einen Namen eingeben'
    setErrors(next)
    if (Object.keys(next).length) return
    const common = { name: name.trim() || null, color, category }
    const link = kind === 'link' && url.trim() ? { url: url.trim() } : {}
    try {
      if (!source) {
        onSaved(await create.mutateAsync({ ...common, ...link, ...(kind === 'file' ? { ics: file!.ics } : {}) }))
        return
      }
      if (file) await sync.mutateAsync({ id: source.id, ics: file.ics })
      onSaved(await update.mutateAsync({ id: source.id, changes: { ...common, ...link } }))
    } catch (err) {
      setErrors(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { _: (err as Error).message })
    }
  }

  const remove = () => {
    if (!confirmDelete) return setConfirmDelete(true)
    del.mutate(source!.id, { onSuccess: onDeleted, onError: (err) => setErrors({ _: err.message }) })
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="mbody">
        {errors._ && <Problem text={errors._} />}
        {!source && (
          <div className="seg full" role="group" aria-label="Woher kommt der Kalender?">
            <button type="button" aria-pressed={kind === 'link'} onClick={() => setKind('link')}>Link</button>
            <button type="button" aria-pressed={kind === 'file'} onClick={() => setKind('file')}>Datei</button>
          </div>
        )}
        {kind === 'link' ? (
          <FormField id="src-url" label={source ? 'Neuer Link (optional)' : 'Link zum Kalender'} error={errors.url}
            hint={source ? `Jetzt von ${source.host}. Leer lassen, um ihn zu behalten.` : undefined}>
            <div className="box"><Icon name="link" />
              <input id="src-url" type="url" inputMode="url" autoComplete="off" spellCheck={false} maxLength={2000}
                placeholder="https:// oder webcal://" value={url} aria-invalid={!!errors.url} onChange={(e) => setUrl(e.target.value)} />
            </div>
          </FormField>
        ) : (
          <FormField id="src-file" label={source ? 'Neue Datei (optional)' : 'Kalender-Datei (.ics)'} error={errors.ics}
            hint={source ? 'Ersetzt die bisherigen Termine.' : 'Eine Datei aktualisiert sich nicht von selbst. Besser ist ein Link, falls deine Uni einen anbietet.'}>
            <label className="box src-file"><Icon name="cal" />
              <span>{file?.name ?? 'Datei auswählen …'}</span>
              <input id="src-file" type="file" accept=".ics,.ical,text/calendar" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
          </FormField>
        )}
        {!source && kind === 'link' && (
          <details className="src-help">
            <summary>Wo finde ich den Link?</summary>
            <p>Such im Portal deiner Uni beim Kalender oder Stundenplan nach „Abonnieren“, „Exportieren“ oder „iCal“ und kopiere den Link. Das geht auch mit den meisten anderen Kalendern.</p>
            <p>Der Link ist persönlich: Wer ihn hat, kann deinen Kalender lesen. Gib ihn nicht weiter.</p>
          </details>
        )}
        <FormField id="src-name" label={source ? 'Name' : 'Name (optional)'} error={errors.name}>
          <div className="box">
            <input id="src-name" autoComplete="off" maxLength={80} placeholder="z. B. TU Wien" value={name} aria-invalid={!!errors.name} onChange={(e) => setName(e.target.value)} />
          </div>
        </FormField>
        <div className="fl">
          <span className="lbl" id="src-cat">Art der Termine</span>
          <div className="seg full" role="group" aria-labelledby="src-cat">
            {(Object.keys(CATEGORY_LABEL) as EventCategory[]).map((c) => (
              <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}>{CATEGORY_LABEL[c]}</button>
            ))}
          </div>
        </div>
        <div className="fl">
          <span className="lbl" id="src-color">Farbe für Termine ohne Kurs</span>
          <div className="swatches" role="radiogroup" aria-labelledby="src-color">
            {COURSE_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={COLOR_NAME[c]} title={COLOR_NAME[c]}
                style={{ background: courseColor(c) }} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>
        {onCourses && <button type="button" className="btn btn-ghost" onClick={onCourses}><Icon name="cap" />Kurse zuordnen</button>}
      </div>
      <div className="mf">
        {source ? (
          <button type="button" className={`btn ${confirmDelete ? 'btn-danger' : 'btn-ghost'} hint`} onClick={remove}
            onBlur={() => setConfirmDelete(false)} disabled={pending}>
            <Icon name="trash" />{confirmDelete ? 'Mit allen Terminen?' : 'Entfernen'}
          </button>
        ) : <span className="hint" />}
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Abbrechen</button>
        <button className="btn btn-primary" disabled={pending}>
          {pending ? (create.isPending || url ? 'Wird geladen …' : 'Moment …') : source ? 'Speichern' : 'Hinzufügen'}
        </button>
      </div>
    </form>
  )
}

function FormField({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className={`fl${error ? ' err' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <span className="msg" role="alert"><Icon name="alert" />{error}</span> : hint && <span className="meta">{hint}</span>}
    </div>
  )
}

// ---------- Kurse zuordnen ----------

function CourseStep({ source, fresh, onDone }: { source: Source; fresh: boolean; onDone: () => void }) {
  const titles = useSourceTitles(source.id)
  const { data: courses } = useCourses()
  const assign = useAssignTitles()
  const [picked, setPicked] = useState<Record<string, string>>({})
  const value = (t: SourceTitle) => picked[t.title] ?? (t.decided ? t.course_id : t.suggestion) ?? ''
  const save = () => {
    const items = titles.data!.map((t) => ({ title: t.title, course_id: value(t) || null }))
    assign.mutate({ id: source.id, items }, { onSuccess: onDone })
  }
  const nothing = !titles.data?.length || !courses?.length

  return (
    <>
      <div className="mbody">
        {fresh && <p className="src-ok"><Icon name="check" />{source.name} ist da: {countLabel(source.upcoming)}.</p>}
        {(titles.isError || assign.isError) && <Problem text={(assign.error ?? titles.error)!.message} />}
        {titles.isPending || !courses ? (
          !titles.isError && <span className="skeleton" style={{ display: 'block', height: 120 }} aria-busy="true" />
        ) : !courses.length ? (
          <p className="set-text">Sobald du unter <Link className="link" to="/lernen">Lernen</Link> Kurse angelegt hast, kannst du ihnen hier die Termine zuordnen.</p>
        ) : !titles.data?.length ? (
          <p className="set-text">In diesem Kalender stehen gerade keine Termine.</p>
        ) : (
          <>
            <p className="set-text">Welcher Termin gehört zu welchem Kurs? Die Zuordnung gilt auch für neue Termine mit demselben Titel.</p>
            <ul className="src-titles">
              {titles.data.map((t, i) => (
                <li key={t.title}>
                  <label htmlFor={`src-t${i}`}><b>{t.title}</b><span className="meta">{t.count}×{!t.decided && t.suggestion && value(t) === t.suggestion ? ' · Vorschlag' : ''}</span></label>
                  <span className="chip select-chip">
                    <select id={`src-t${i}`} value={value(t)} onChange={(e) => setPicked((p) => ({ ...p, [t.title]: e.target.value }))}>
                      <option value="">Kein Kurs</option>
                      {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <Icon name="chev-d" />
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="mf">
        <span className="hint" />
        {nothing ? <button className="btn btn-primary" onClick={onDone}>Fertig</button> : (
          <>
            {fresh && <button className="btn btn-ghost" onClick={onDone}>Später</button>}
            <button className="btn btn-primary" onClick={save} disabled={assign.isPending}>{assign.isPending ? 'Speichert …' : 'Speichern'}</button>
          </>
        )}
      </div>
    </>
  )
}
