import { type CSSProperties, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { type CalEvent, type StudyBlock, useCalendar } from '../../api/calendar'
import { useCourses } from '../../api/courses'
import { useSources, useUpdateSource } from '../../api/sources'
import { Icon } from '../../components/Icon'
import { addDays, startOfDay, startOfWeek } from '../../lib/dates'
import { courseColor } from '../../lib/labels'
import { useNarrow } from '../../lib/useNarrow'
import { useNow } from '../../lib/useNow'
import { type DialogTarget, EventDialog } from './EventDialog'
import { ImportedEventDialog } from './ImportedEventDialog'
import { MiniMonth } from './MiniMonth'
import { type CalItem, dayKey, isoWeek, type Layer, LAYERS, MONTH, monthGrid, nextSlot, parseDayKey, toItems } from './model'
import { MonthView } from './MonthView'
import { SourcesDialog } from './SourcesDialog'
import { WeekView } from './WeekView'

const VIEWS = [
  { key: 'monat', label: 'Monat' },
  { key: 'woche', label: 'Woche' },
  { key: 'tag', label: 'Tag' },
] as const
type ViewKey = (typeof VIEWS)[number]['key']

const LAYER_KEY = 'planova-kalender-ebenen'

function useLayers() {
  const [hidden, setHidden] = useState<Layer[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(LAYER_KEY) ?? '[]')
    } catch {
      return []
    }
  })
  const toggle = (layer: Layer) =>
    setHidden((h) => {
      const next = h.includes(layer) ? h.filter((x) => x !== layer) : [...h, layer]
      localStorage.setItem(LAYER_KEY, JSON.stringify(next))
      return next
    })
  return { hidden, toggle }
}

function editTarget(item: CalItem): DialogTarget {
  return item.kind === 'event'
    ? { mode: 'edit', kind: 'event', event: item.source as CalEvent }
    : { mode: 'edit', kind: 'block', block: item.source as StudyBlock }
}

export function CalendarPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const now = useNow()
  /** Am Handy haben nur drei Tage nebeneinander Platz */
  const narrow = useNarrow()
  const view: ViewKey = VIEWS.some((v) => v.key === params.get('ansicht')) ? (params.get('ansicht') as ViewKey) : 'woche'
  const date = parseDayKey(params.get('datum')) ?? startOfDay(now)

  const { start, end, days } = useMemo(() => {
    if (view === 'tag') return { start: date, end: addDays(date, 1), days: [date] }
    if (view === 'woche') {
      if (narrow) return { start: date, end: addDays(date, 3), days: [0, 1, 2].map((i) => addDays(date, i)) }
      const mo = startOfWeek(date)
      return { start: mo, end: addDays(mo, 7), days: Array.from({ length: 7 }, (_, i) => addDays(mo, i)) }
    }
    const grid = monthGrid(date)
    return { start: grid[0], end: addDays(grid[41], 1), days: grid }
  }, [view, date, narrow])

  const cal = useCalendar(start, end)
  const { data: courses = [] } = useCourses('all')
  const { data: sources } = useSources()
  const updateSource = useUpdateSource()
  const { hidden, toggle } = useLayers()
  const items = useMemo(
    () => toItems(cal.data, courses, sources).filter((i) => !hidden.includes(i.layer)),
    [cal.data, courses, sources, hidden],
  )

  const [dialog, setDialog] = useState<DialogTarget | null>(null)
  // Aus Suche und Notizen: ?eintrag=ID öffnet den Eintrag, auch wenn seine Ebene ausgeblendet ist
  const linkedId = params.get('eintrag')
  const linked = useMemo(() => {
    const item = linkedId ? toItems(cal.data, courses).find((i) => i.id === linkedId && i.kind !== 'deadline') : undefined
    return item ? editTarget(item) : null
  }, [linkedId, cal.data, courses])
  const target = dialog ?? linked
  const imported = target?.mode === 'edit' && target.kind === 'event' && target.event.source_id ? target.event : null
  // Aus den Einstellungen: ?importieren=1 öffnet die Verwaltung
  const managing = params.has('importieren')
  const manage = (on: boolean) =>
    setParams((p) => {
      const q = new URLSearchParams(p)
      if (on) q.set('importieren', '1')
      else q.delete('importieren')
      return q
    }, { replace: true })
  const closeDialog = () => {
    setDialog(null)
    if (!linkedId) return
    setParams((p) => {
      const q = new URLSearchParams(p)
      q.delete('eintrag')
      return q
    }, { replace: true })
  }

  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  const go = (next: { ansicht?: ViewKey; datum?: Date }) =>
    setParams((p) => {
      const q = new URLSearchParams(p)
      const v = next.ansicht ?? view
      const d = next.datum ?? date
      if (v === 'woche') q.delete('ansicht')
      else q.set('ansicht', v)
      if (dayKey(d) === dayKey(now)) q.delete('datum')
      else q.set('datum', dayKey(d))
      return q
    })

  const shift = (dir: -1 | 1) => {
    if (view === 'tag') go({ datum: addDays(date, dir) })
    else if (view === 'woche') go({ datum: addDays(date, (narrow ? 3 : 7) * dir) })
    else go({ datum: new Date(date.getFullYear(), date.getMonth() + dir, 1) })
  }

  // Tastatur: ← → blättern, T = heute, N = neuer Eintrag
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input, textarea, select, [contenteditable], dialog')) return
      if (e.key === 'ArrowLeft') shift(-1)
      else if (e.key === 'ArrowRight') shift(1)
      else if (e.key.toLowerCase() === 't') go({ datum: now })
      else if (e.key.toLowerCase() === 'n') setDialog({ mode: 'create', kind: 'event', start: nextSlot(date, now), allDay: false })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const open = (item: CalItem) => {
    if (item.kind === 'deadline') navigate(`/aufgaben?aufgabe=${item.id}`)
    else setDialog(editTarget(item))
  }
  const create = (s: Date, allDay: boolean) => setDialog({ mode: 'create', kind: 'event', start: s, allDay })
  const pickDay = (d: Date) => go({ ansicht: 'tag', datum: d })

  const titleDate = view === 'woche' && !narrow ? addDays(start, 3) : date
  const title =
    view === 'tag'
      ? date.toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })
      : `${MONTH.format(titleDate)} ${titleDate.getFullYear()}`

  return (
    <>
      <main className="main cal-main">
        <div className="top">
          <div className="cal-title">
            <h1>{title}</h1>
            {view !== 'monat' && <span className="meta">KW {isoWeek(date)}</span>}
          </div>
          <div className="r cal-tools">
            <div className="seg" role="group" aria-label="Ansicht">
              {VIEWS.map((v) => (
                <button key={v.key} aria-pressed={view === v.key} onClick={() => go({ ansicht: v.key })}>
                  {narrow && v.key === 'woche' ? '3 Tage' : v.label}
                </button>
              ))}
            </div>
            <button className="icon-btn" onClick={() => shift(-1)} aria-label="Zurück (←)"><Icon name="chev-l" /></button>
            <button className="btn btn-ghost" onClick={() => go({ datum: now })} title="Heute (T)">Heute</button>
            <button className="icon-btn" onClick={() => shift(1)} aria-label="Weiter (→)"><Icon name="chev-r" /></button>
            <button className="btn btn-primary" title="Neuer Eintrag (N)"
              onClick={() => setDialog({ mode: 'create', kind: 'event', start: nextSlot(date, now), allDay: false })}>
              <Icon name="plus" />Termin
            </button>
          </div>
        </div>

        {cal.isError && (
          <div className="banner-note" role="alert">
            <Icon name="wifi-off" />
            <span><b>Kalender konnte nicht geladen werden.</b> {cal.error.message}. Läuft das Backend?</span>
            <button className="btn btn-ghost" onClick={() => cal.refetch()}>Erneut versuchen</button>
          </div>
        )}

        <div className="cal-layout">
          <section className={`card cal-card${cal.isFetching && !cal.isPending ? ' loading' : ''}`} aria-busy={cal.isPending}>
            {view === 'monat' ? (
              <MonthView month={date} items={items} now={now} onOpen={open} onPickDay={pickDay}
                onCreate={narrow ? pickDay : create} />
            ) : (
              <WeekView days={days} items={items} now={now} onOpen={open} onCreate={create} onPickDay={pickDay} />
            )}
          </section>

          <aside className="cal-side">
            <MiniMonth key={`${date.getFullYear()}-${date.getMonth()}`} selected={date} rangeStart={view === 'monat' ? date : start}
              rangeEnd={view === 'monat' ? date : end} now={now} onPick={(d) => go({ datum: d })} />
            <section className="card pad layers" aria-labelledby="layers-h">
              <h2 className="h-card" id="layers-h">Kalender</h2>
              <ul>
                {LAYERS.map((l) => (
                  <li key={l.key}>
                    <label style={{ '--lc': l.color } as CSSProperties}>
                      <input type="checkbox" checked={!hidden.includes(l.key)} onChange={() => toggle(l.key)} />
                      <span className="box-cb" aria-hidden="true"><Icon name="check" /></span>
                      {l.label}
                    </label>
                  </li>
                ))}
              </ul>
              {!!sources?.length && (
                <>
                  <h3 className="eyebrow">Importiert</h3>
                  <ul>
                    {sources.map((s) => {
                      const shown = updateSource.isPending && updateSource.variables.id === s.id ? !!updateSource.variables.changes.enabled : s.enabled
                      return (
                        <li key={s.id}>
                          <label style={{ '--lc': courseColor(s.color) } as CSSProperties}>
                            <input type="checkbox" checked={shown} onChange={() => updateSource.mutate({ id: s.id, changes: { enabled: !shown } })} />
                            <span className="box-cb" aria-hidden="true"><Icon name="check" /></span>
                            <span className="nm">{s.name}</span>
                            {s.last_error && <><Icon name="alert" className="warn" /><span className="sr-only">konnte nicht aktualisiert werden</span></>}
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
              <button className="btn btn-ghost" onClick={() => manage(true)}>
                <Icon name={sources?.length ? 'sliders' : 'plus'} />{sources?.length ? 'Importe verwalten' : 'Kalender importieren'}
              </button>
              <p className="meta hint-line">Tipp: In eine freie Stelle {narrow ? 'tippen' : 'klicken'}, um dort etwas einzutragen.</p>
            </section>
          </aside>
        </div>
      </main>

      {managing && <SourcesDialog onClose={() => manage(false)} onDone={(msg) => (manage(false), setToast(msg))} />}
      {imported && (
        <ImportedEventDialog key={`${imported.id}:${imported.starts_at}`} event={imported} source={sources?.find((s) => s.id === imported.source_id)}
          onClose={closeDialog} onDone={(msg) => (closeDialog(), setToast(msg))} />
      )}
      {target && !imported && (
        <EventDialog
          key={dialog ? JSON.stringify(dialog) : linkedId}
          target={target}
          onClose={closeDialog}
          onDone={(msg) => {
            closeDialog()
            setToast(msg)
          }}
        />
      )}
      {toast && <div className="toast" role="status"><span>{toast}</span></div>}
    </>
  )
}
