import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { type Editor, EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'

import { hasDraft, type Note, type SaveState, useAutosave, useDeleteNote, useUpdateNote } from '../../api/notes'
import type { Course } from '../../api/types'
import { Icon, type IconName } from '../../components/Icon'
import { courseColor } from '../../lib/labels'
import { cleanTitle, cleanUrl, countWords, fullDate, noteDate } from './format'
import { LinkedItems } from './LinkedItems'
import { TagInput } from './TagInput'

const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    underline: false,                          // gibt es in Markdown nicht
    link: { openOnClick: false, defaultProtocol: 'https', protocols: ['mailto'] },
  }),
  TaskList,
  TaskItem.configure({
    nested: true,
    a11y: { checkboxLabel: (node) => node.textContent || 'Leerer Punkt' },
  }),
  Placeholder.configure({ placeholder: 'Schreib los … „## “ macht eine Überschrift, „- “ eine Liste' }),
  Markdown,
]

interface Props {
  note: Note
  courses: Course[]
  back: ReactNode
  focusTitle: boolean
  onTag: (tag: string) => void
  onDeleted: (title: string) => void
}

export function NoteEditor({ note, courses, back, focusTitle, onTag, onDeleted }: Props) {
  const { state, change, flush } = useAutosave(note.id)
  const update = useUpdateNote(note.id)
  const [title, setTitle] = useState(note.title)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const known = useRef(note.content)           // Stand, den der Editor gerade zeigt

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: note.content,
    contentType: 'markdown',
    editorProps: {
      attributes: { class: 'md', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Inhalt der Notiz' },
      handleClick: (_view, _pos, event) => {
        const href = (event.target as HTMLElement).closest('a')?.getAttribute('href')
        if (!href || !(event.metaKey || event.ctrlKey)) return false
        openUrl(href)
        return true
      },
    },
    onUpdate: ({ editor: e }) => {
      known.current = e.getMarkdown()
      change({ content: known.current })
    },
  })

  // Neuerer Stand vom Server (z. B. am Handy geändert): übernehmen, solange hier nichts Ungespeichertes liegt
  useEffect(() => {
    if (!editor || hasDraft(note.id)) return
    if (note.content !== known.current) {
      known.current = note.content
      editor.commands.setContent(note.content, { contentType: 'markdown', emitUpdate: false })
    }
  }, [editor, note.id, note.content])
  const [seenTitle, setSeenTitle] = useState(note.title)
  if (note.title !== seenTitle) {
    setSeenTitle(note.title)
    if (!hasDraft(note.id) && cleanTitle(title) !== note.title) setTitle(note.title)
  }

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus()
  }, [focusTitle])

  const words = useEditorState({ editor, selector: ({ editor: e }) => countWords(e?.getText() ?? '') }) ?? 0
  const course = courses.find((c) => c.id === note.course_id)

  return (
    <div className="note-grid">
      {back}
      <Toolbar editor={editor} note={note} state={state} onRetry={flush} onDeleted={onDeleted}
        onPin={() => update.mutate({ pinned: !note.pinned })} />
      <div className="note-main">
        <label htmlFor="note-title" className="sr-only">Titel</label>
        <textarea
          id="note-title"
          ref={titleRef}
          className="note-title"
          rows={1}
          placeholder="Titel"
          maxLength={200}
          value={title}
          onChange={(e) => {
            const next = e.target.value.replace(/\n/g, ' ')
            setTitle(next)
            change({ title: cleanTitle(next) })
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionEnd === title.length)) {
              e.preventDefault()
              editor?.commands.setTextSelection(0)
              editor?.view.focus()             // sofort; commands.focus() wartet einen Bildaufbau
            }
          }}
        />
        <div className="note-tags">
          {course && <span className="tag"><i className="dot" style={{ background: courseColor(course.color) }} /><span>{course.short_name || course.name}</span></span>}
          <TagInput tags={note.tags} onChange={(tags) => update.mutate({ tags })} onOpen={onTag} />
        </div>
        {update.isError && <p className="meta err-line" role="alert">{update.error.message}</p>}
        <EditorContent editor={editor} />
      </div>

      <aside className="note-side" aria-label="Details">
        <h2 className="sec-h">Details</h2>
        <dl className="kvg">
          <dt><label htmlFor="note-course">Kurs</label></dt>
          <dd>
            <span className="inline-select">
              <select id="note-course" value={note.course_id ?? ''} onChange={(e) => update.mutate({ course_id: e.target.value || null })}>
                <option value="">Keiner</option>
                {/* archivierter Kurs: steht nicht in der Liste der aktiven */}
                {note.course_id && !course && <option value={note.course_id}>Anderer Kurs</option>}
                {courses.map((c) => <option key={c.id} value={c.id}>{c.short_name || c.name}</option>)}
              </select>
              <Icon name="chev-d" size={14} />
            </span>
          </dd>
          <dt>Erstellt</dt><dd>{fullDate(note.created_at)}</dd>
          <dt>Wörter</dt><dd className="tnum">{words}</dd>
        </dl>
        <div className="hr" />
        <LinkedItems note={note} />
      </aside>
    </div>
  )
}

function openUrl(href: string) {
  const url = cleanUrl(href)
  if (url) window.open(url, '_blank', 'noopener,noreferrer')
}

// ---------- Werkzeugleiste ----------

function Toolbar({ editor, note, state, onRetry, onPin, onDeleted }: {
  editor: Editor | null
  note: Note
  state: SaveState
  onRetry: () => void
  onPin: () => void
  onDeleted: (title: string) => void
}) {
  const [linking, setLinking] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const del = useDeleteNote()
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: !!e?.isActive('bold'),
      italic: !!e?.isActive('italic'),
      heading: !!e?.isActive('heading'),
      bullet: !!e?.isActive('bulletList'),
      task: !!e?.isActive('taskList'),
      link: !!e?.isActive('link'),
      href: (e?.getAttributes('link').href as string | undefined) ?? '',
    }),
  })

  const tool = (label: string, on: boolean | undefined, run: () => void, content: IconName | ReactNode) => (
    <button type="button" className="tool" aria-label={label} title={label} aria-pressed={!!on}
      onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {typeof content === 'string' ? <Icon name={content as IconName} /> : content}
    </button>
  )
  const chain = () => editor!.chain().focus()

  return (
    <div className="note-bar-wrap">
      <div className="note-bar" role="toolbar" aria-label="Formatierung">
        {tool('Fett (⌘B)', active?.bold, () => chain().toggleBold().run(), <b>B</b>)}
        {tool('Kursiv (⌘I)', active?.italic, () => chain().toggleItalic().run(), <em>I</em>)}
        {tool('Überschrift', active?.heading, () => chain().toggleHeading({ level: 2 }).run(), 'text')}
        {tool('Liste', active?.bullet, () => chain().toggleBulletList().run(), 'list')}
        {tool('Checkliste', active?.task, () => chain().toggleTaskList().run(), 'checklist')}
        {tool('Link', active?.link || linking, () => setLinking((v) => !v), 'link')}
        {tool('Tag hinzufügen', false, () => document.getElementById('note-tag')?.focus(), 'hash')}
        <span className="end">
          <SaveLabel state={state} updatedAt={note.updated_at} onRetry={onRetry} />
          <button type="button" className="tool" aria-pressed={note.pinned} onClick={onPin}
            aria-label={note.pinned ? 'Nicht mehr anheften' : 'Anheften'} title={note.pinned ? 'Nicht mehr anheften' : 'Anheften'}>
            <Icon name="pushpin" />
          </button>
          <button type="button" className={`tool${confirming ? ' danger' : ''}`} disabled={del.isPending}
            aria-label={confirming ? 'Wirklich löschen' : 'Notiz löschen'} title="Notiz löschen"
            onBlur={() => setConfirming(false)}
            onClick={() => (confirming ? del.mutate(note.id, { onSuccess: () => onDeleted(note.title) }) : setConfirming(true))}>
            <Icon name="trash" />{confirming && 'Löschen?'}
          </button>
        </span>
      </div>
      {linking && editor && (
        <LinkForm editor={editor} href={active?.href ?? ''} onClose={() => setLinking(false)} />
      )}
      {del.isError && <p className="meta err-line" role="alert">{del.error.message}</p>}
    </div>
  )
}

function SaveLabel({ state, updatedAt, onRetry }: { state: SaveState; updatedAt: string; onRetry: () => void }) {
  if (state.status === 'error') {
    return (
      <span className="save err" role="alert" title={state.message}>
        Nicht gespeichert <button type="button" onClick={onRetry}>Erneut</button>
      </span>
    )
  }
  return <span className="save">{state.status === 'saved' ? `Gespeichert · ${noteDate(updatedAt)}` : 'Speichert …'}</span>
}

function LinkForm({ editor, href, onClose }: { editor: Editor; href: string; onClose: () => void }) {
  const [url, setUrl] = useState(href)
  const [error, setError] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const clean = cleanUrl(url)
    if (!clean) return setError(true)
    const chain = editor.chain().focus().extendMarkRange('link')
    // Ohne markierten Text wird die Adresse selbst eingefügt
    if (editor.state.selection.empty && !href) {
      chain.insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href: clean } }] }).run()
    } else chain.setLink({ href: clean }).run()
    onClose()
  }
  return (
    <form className="link-form" onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && (editor.commands.focus(), onClose())}>
      <label htmlFor="link-url" className="sr-only">Adresse</label>
      <input id="link-url" autoFocus placeholder="https://…" value={url} aria-invalid={error}
        onChange={(e) => (setUrl(e.target.value), setError(false))} />
      {error && <span className="meta err-line" role="alert">Keine gültige Adresse</span>}
      {href && (
        <>
          <button type="button" className="btn btn-ghost sm" onClick={() => openUrl(href)}>Öffnen</button>
          <button type="button" className="btn btn-ghost sm"
            onClick={() => (editor.chain().focus().extendMarkRange('link').unsetLink().run(), onClose())}>Entfernen</button>
        </>
      )}
      <button type="submit" className="btn btn-primary sm">{href ? 'Ändern' : 'Einfügen'}</button>
    </form>
  )
}
