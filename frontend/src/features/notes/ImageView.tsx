import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { type ComponentProps, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { ApiError } from '../../api/client'
import { useNoteImage } from '../../api/images'
import { Icon } from '../../components/Icon'
import { cleanAlt } from './imageNode'

/** <img> für eine Datei im Speicher; gibt sie wieder frei, sobald das Bild verschwindet */
function BlobImage({ blob, ...props }: { blob: Blob } & ComponentProps<'img'>) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    ref.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return <img ref={ref} {...props} />
}

export function ImageView({ node, selected, updateAttributes, deleteNode, editor, getPos }: ReactNodeViewProps) {
  const { id, alt } = node.attrs as { id: string; alt: string }
  const { data: blob, error, isError, refetch, upload } = useNoteImage(id)
  const [open, setOpen] = useState(false)
  const missing = error instanceof ApiError && error.status === 404

  const leaveCaption = () => {
    const pos = getPos()
    if (pos === undefined) return
    editor.commands.setTextSelection(pos + node.nodeSize)
    editor.view.focus()                                          // sofort; commands.focus() wartet einen Bildaufbau
  }

  return (
    <NodeViewWrapper as="figure" className={`note-img${selected ? ' sel' : ''}`}>
      <div className="frame" contentEditable={false}>
        {blob && <BlobImage blob={blob} alt={alt || 'Bild ohne Beschreibung'} draggable={false} onDoubleClick={() => setOpen(true)} />}
        {!blob && !isError && <div className="skeleton" role="status" aria-label="Bild lädt" />}
        {!blob && isError && (
          <p className="gone">
            {missing ? 'Dieses Bild gibt es nicht mehr.' : 'Das Bild konnte nicht geladen werden.'}
            {!missing && <button type="button" className="btn btn-ghost sm" onClick={() => void refetch()}>Erneut laden</button>}
          </p>
        )}
        <span className="acts">
          {blob && <button type="button" onClick={() => setOpen(true)} aria-label="Bild groß ansehen" title="Groß ansehen"><Icon name="eye" /></button>}
          <button type="button" onClick={deleteNode} aria-label="Bild entfernen" title="Entfernen"><Icon name="trash" /></button>
        </span>
      </div>
      {upload && (
        <p className={`meta${upload.error ? ' err-line' : ''}`} role={upload.error ? 'alert' : 'status'} contentEditable={false}>
          {!upload.error ? 'Wird hochgeladen …'
            : upload.retrying ? `Noch nicht hochgeladen: ${upload.error}. Neuer Versuch läuft.` : `Nicht gespeichert: ${upload.error}`}
        </p>
      )}
      <figcaption contentEditable={false}>
        <input value={alt} maxLength={200} placeholder="Beschreibung hinzufügen" aria-label="Beschreibung des Bildes"
          className={alt ? undefined : 'no-alt'}
          onChange={(e) => updateAttributes({ alt: cleanAlt(e.target.value) })}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return
            e.preventDefault()
            leaveCaption()
          }} />
      </figcaption>
      {open && blob && createPortal(<Lightbox blob={blob} alt={alt} onClose={() => setOpen(false)} />, document.body)}
    </NodeViewWrapper>
  )
}

function Lightbox({ blob, alt, onClose }: { blob: Blob; alt: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} className="lightbox" aria-label={alt || 'Bild'} onCancel={(e) => (e.preventDefault(), onClose())} onClick={onClose}>
      <button type="button" className="icon-btn" aria-label="Schließen"><Icon name="x" /></button>
      <BlobImage blob={blob} alt={alt || 'Bild ohne Beschreibung'} />
    </dialog>
  )
}
