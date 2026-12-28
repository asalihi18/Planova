import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { type SearchArea, type SearchHit, useSearch } from '../../api/search'
import { Icon, type IconName } from '../../components/Icon'
import { NAV, SETTINGS } from '../../components/nav'
import { courseColor } from '../../lib/labels'
import { AREA_LABEL, hitHref, hitWhen, KIND, searchWords, splitMatches, stateLabel } from './format'

const PER_GROUP = 5

interface Item {
  key: string
  href: string
  icon: IconName
  node: ReactNode
}

/** Suchfenster (⌘K): alle Bereiche durchsuchen oder zu einer Seite springen. */
export function SearchPalette({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const [q, setQ] = useState('')                    // folgt der Eingabe mit kurzer Pause
  const [area, setArea] = useState<SearchArea | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  /** Enter gedrückt, bevor die Treffer da waren */
  const [waiting, setWaiting] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    document.getElementById('palette-q')?.focus()
    return () => dialog?.close()
  }, [])

  const wanted = text.trim()
  useEffect(() => {
    if (wanted === q) return
    const t = window.setTimeout(() => setQ(wanted), wanted ? 180 : 0)
    return () => window.clearTimeout(t)
  }, [wanted, q])

  const search = useSearch(q)
  const current = wanted === q && !search.isPlaceholderData && !search.isFetching
  const result = q && wanted ? search.data : undefined
  const words = useMemo(() => searchWords(q), [q])

  // Ein Bereich ohne Treffer kann nicht ausgewählt bleiben
  const shownArea = result?.groups.some((g) => g.area === area) ? area : null
  const pages = [...NAV, SETTINGS].filter((n) => n.label.toLowerCase().startsWith(wanted.toLowerCase()))

  const groups: { key: string; title: string; total?: number; hidden?: number; area?: SearchArea; items: Item[] }[] = []
  if (pages.length && !shownArea) {
    groups.push({
      key: 'pages', title: 'Springe zu',
      items: pages.map((p) => ({ key: p.to, href: p.to, icon: p.icon, node: <span className="t"><b>{p.label}</b></span> })),
    })
  }
  for (const g of result?.groups ?? []) {
    if (shownArea && g.area !== shownArea) continue
    const hits = shownArea ? g.hits : g.hits.slice(0, PER_GROUP)
    groups.push({
      key: g.area, title: AREA_LABEL[g.area], total: g.total, hidden: g.total - hits.length, area: g.area,
      items: hits.map((h) => ({ key: `${h.kind}:${h.id}`, href: hitHref(h), icon: KIND[h.kind].icon, node: <Hit hit={h} words={words} /> })),
    })
  }
  const items = groups.flatMap((g) => g.items)
  const active = items.find((i) => i.key === activeKey) ?? items[0]
  const optionId = (key: string) => `hit-${key.replace(/[^\w-]/g, '-')}`

  const open = (item: Item) => {
    onClose()
    navigate(item.href)
  }

  const activeHref = active?.href
  useEffect(() => {
    if (!waiting || !current) return
    if (activeHref) {
      onClose()
      navigate(activeHref)
    }
  }, [waiting, current, activeHref, navigate, onClose])

  const move = (step: number) => {
    if (!items.length) return
    const next = items[(items.indexOf(active) + step + items.length) % items.length]
    setActiveKey(next.key)
    document.getElementById(optionId(next.key))?.scrollIntoView({ block: 'nearest' })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown') move(1)
    else if (e.key === 'ArrowUp') move(-1)
    else if (e.key === 'Enter') {
      if (!wanted || current || search.isError) {
        if (active) open(active)
      } else setWaiting(true)
    } else return
    e.preventDefault()
  }

  const pickArea = (next: SearchArea | null) => {
    setArea(next)
    setActiveKey(null)
    listRef.current?.scrollTo(0, 0)
    document.getElementById('palette-q')?.focus()
  }

  return (
    <dialog ref={ref} className="modal palette" aria-label="Suche" onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pal-in">
        <Icon name="search" />
        <label htmlFor="palette-q" className="sr-only">Planova durchsuchen</label>
        <input
          id="palette-q" type="text" role="combobox" aria-expanded={items.length > 0} aria-controls="palette-list"
          aria-activedescendant={active && optionId(active.key)} aria-autocomplete="list" autoComplete="off" spellCheck={false}
          placeholder="Aufgaben, Termine, Notizen, Kurse …" maxLength={200} value={text}
          onChange={(e) => {
            setText(e.target.value)
            setActiveKey(null)
            setWaiting(false)
          }}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="kbd" onClick={onClose} aria-label="Suche schließen">esc</button>
      </div>

      {!!result?.groups.length && (
        <div className="chips pal-chips" role="group" aria-label="Bereich">
          <button type="button" className="chip" aria-pressed={!shownArea} onClick={() => pickArea(null)}>
            Alle<span className="c">{result.total}</span>
          </button>
          {result.groups.map((g) => (
            <button key={g.area} type="button" className="chip" aria-pressed={shownArea === g.area} onClick={() => pickArea(g.area)}>
              {AREA_LABEL[g.area]}<span className="c">{g.total}</span>
            </button>
          ))}
        </div>
      )}

      <div className="pal-list" ref={listRef}>
        <div id="palette-list" role="listbox" aria-label="Treffer">
          {groups.map((g) => (
            <div key={g.key} role="group" aria-labelledby={`pal-${g.key}`}>
              <div className="sec-h" id={`pal-${g.key}`}>{g.title}</div>
              {g.items.map((i) => (
                <Link key={i.key} id={optionId(i.key)} to={i.href} role="option" aria-selected={i === active} tabIndex={-1}
                  className="hit" onMouseMove={() => i !== active && setActiveKey(i.key)}
                  onClick={(e) => !(e.metaKey || e.ctrlKey || e.shiftKey) && onClose()}>
                  <Icon name={i.icon} />{i.node}
                </Link>
              ))}
              {!!g.hidden && (shownArea
                ? <p className="meta pal-more">{g.hidden} weitere. Mit einem zusätzlichen Wort findest du genauer.</p>
                : <button type="button" className="link pal-more" tabIndex={-1} onClick={() => pickArea(g.area!)}>{g.hidden} weitere in {g.title}</button>)}
            </div>
          ))}
        </div>
        {wanted && search.isError && (
          <div className="banner-note" role="alert">
            <Icon name="wifi-off" /><span><b>Suche nicht möglich.</b> {search.error.message}.</span>
            <button type="button" className="btn btn-ghost" onClick={() => search.refetch()}>Erneut</button>
          </div>
        )}
        {wanted && !search.isError && current && result?.total === 0 && (
          <p className="meta pal-none">Nichts gefunden für „{wanted}“.</p>
        )}
      </div>
      <p className="sr-only" role="status">{wanted && current && result ? `${result.total} Treffer` : ''}</p>
      <div className="pal-foot" aria-hidden="true">
        <span><kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> auswählen</span>
        <span><kbd className="kbd">↵</kbd> öffnen</span>
      </div>
    </dialog>
  )
}

function Marked({ text, words }: { text: string; words: string[] }) {
  return splitMatches(text, words).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
}

function Hit({ hit, words }: { hit: SearchHit; words: string[] }) {
  const kind = KIND[hit.kind]
  const state = stateLabel(hit)
  // „Lernblock“, „Thema“: im gemeinsamen Bereich sonst nicht zu unterscheiden
  const label = hit.kind === 'study_block' || hit.kind === 'topic' ? kind.label : null
  const course = hit.kind === 'course' ? null : hit.course
  const info = [label, hit.recurring && hit.kind === 'event' ? 'Serie' : null, state].filter(Boolean).join(' · ')
  const when = hitWhen(hit)
  return (
    <>
      <span className={`t${hit.state === 'done' && hit.kind === 'task' ? ' done' : ''}`}>
        <b>{hit.kind === 'course' && hit.course && <i className="dot" style={{ background: courseColor(hit.course.color) }} />}<Marked text={hit.title} words={words} /></b>
        {hit.snippet && <span className="sn"><Marked text={hit.snippet} words={words} /></span>}
        {(info || course || hit.detail) && (
          <span className="meta">
            {info && <span>{info}</span>}
            {course && <span><i className="dot" style={{ background: courseColor(course.color) }} /><Marked text={course.name} words={words} /></span>}
            {hit.detail && <span><Marked text={hit.detail} words={words} /></span>}
          </span>
        )}
      </span>
      {when && <span className="when">{when}</span>}
    </>
  )
}
