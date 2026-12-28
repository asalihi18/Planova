/** Bild als eigener Absatz im Editor. Im Text steht ![Beschreibung](planova:<Kennung>), das Bild selbst liegt im Backend. */
import { Markdown } from '@tiptap/markdown'
import { TextSelection } from '@tiptap/pm/state'
import { type Editor, type JSONContent, Node, ReactNodeViewRenderer } from '@tiptap/react'

import { ImageView } from './ImageView'

const SRC = /^planova:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/

/** Einzeilig und ohne Zeichen, die das Bild im Markdown zerreißen würden */
export const cleanAlt = (raw: string) => raw.replace(/\s+/g, ' ').replace(/[[\]\\`<>&]/g, '').slice(0, 200)

export const NoteImage = Node.create({
  name: 'noteImage',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes: () => ({ id: { default: null }, alt: { default: '' } }),
  parseHTML: () => [{
    tag: 'img[data-planova-image]',
    getAttrs: (el) => ({ id: el.getAttribute('data-planova-image'), alt: el.getAttribute('alt') ?? '' }),
  }],
  renderHTML: ({ node }) => ['img', { 'data-planova-image': node.attrs.id, alt: node.attrs.alt }],
  addNodeView: () => ReactNodeViewRenderer(ImageView),

  markdownTokenName: 'image',
  parseMarkdown: (token, helpers) => {
    const id = SRC.exec(token.href ?? '')?.[1]
    if (id) return helpers.createNode('noteImage', { id, alt: token.text ?? '' })
    // Bilder von fremden Seiten nicht laden (die Seite würde es mitbekommen), nur verlinken
    const href = token.href ?? ''
    return helpers.createNode('paragraph', {}, [helpers.createTextNode(token.text || href || 'Bild', href ? [{ type: 'link', attrs: { href } }] : [])])
  },
  renderMarkdown: (node) => `![${cleanAlt(node.attrs?.alt ?? '').trim()}](planova:${node.attrs?.id})`,
})

/** Zerlegt einen Absatz mit Bildern in Text, Bild, Text; Leerraum an den Rändern fällt weg */
function splitBlock(block: JSONContent): JSONContent[] {
  const parts: JSONContent[] = []
  let text: JSONContent[] = []
  const flush = () => {
    const first = text[0]
    const last = text.at(-1)
    if (first?.text) first.text = first.text.trimStart()
    if (last?.text) last.text = last.text.trimEnd()
    text = text.filter((n) => n.type !== 'text' || n.text)
    if (text.length) parts.push({ ...block, content: text })
    text = []
  }
  for (const child of block.content ?? []) {
    if (child.type === 'noteImage') {
      flush()
      parts.push(child)
    } else text.push(child)
  }
  flush()
  return parts
}

/** Im Markdown kann ein Bild mitten im Satz oder direkt nach einem Listenpunkt stehen, im Editor ist es ein eigener Absatz. */
function separateImages(node: JSONContent): JSONContent {
  if (!node.content) return node
  const content = node.content.map(separateImages).flatMap((child) => {
    if (child.type !== 'paragraph' && child.type !== 'heading') return child
    if (node.type === 'paragraph' || node.type === 'heading') return child.content ?? []     // Verweis auf ein fremdes Bild
    return child.content?.some((n) => n.type === 'noteImage') ? splitBlock(child) : child
  })
  // Listenpunkte müssen mit einem Absatz beginnen
  if (/Item$/.test(node.type ?? '') && content[0]?.type === 'noteImage') content.unshift({ type: 'paragraph' })
  return { ...node, content }
}

export const NoteMarkdown = Markdown.extend({
  onBeforeCreate(event) {
    this.parent?.(event)
    const { markdown, options } = this.editor
    if (!markdown) return
    const parse = markdown.parse.bind(markdown)
    markdown.parse = (text) => separateImages(parse(text))
    if (options.content && typeof options.content === 'object') options.content = separateImages(options.content as JSONContent)
  },
})

/** Fügt Bilder an der Schreibmarke oder an einer Stelle ein und setzt die Schreibmarke dahinter. */
export function insertImages(editor: Editor, ids: string[], at?: number) {
  const { doc, selection } = editor.state
  const place = at === undefined ? { from: selection.from, to: selection.to } : Math.min(at, doc.content.size)
  editor.chain().focus()
    .insertContentAt(place, ids.map((id) => ({ type: 'noteImage', attrs: { id, alt: '' } })))
    .command(({ tr }) => {
      // Nicht das Bild markiert lassen, sonst ersetzt der nächste Buchstabe es
      const end = tr.selection.to
      if (!tr.doc.nodeAt(end)) tr.insert(end, editor.schema.nodes.paragraph!.create())
      tr.setSelection(TextSelection.near(tr.doc.resolve(end), 1))
      return true
    })
    .run()
}
