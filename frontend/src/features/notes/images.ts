/** Fotos vor dem Hochladen verkleinern. Dabei fallen auch Aufnahmeort und Kameradaten weg. */

const MAX_SIDE = 1800
const MAX_BYTES = 5_000_000
const QUALITY = 0.82

export function imageFiles(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name))
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY))

/** Wirft einen Fehler mit verständlicher Meldung, wenn der Browser das Bild nicht öffnen kann. */
export async function prepareImage(file: File): Promise<Blob> {
  if (file.type === 'image/gif') {
    // unverändert, sonst ginge die Bewegung verloren
    if (file.size > MAX_BYTES) throw new Error('Das GIF ist zu groß (höchstens 5 MB)')
    return file
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw new Error(/hei[cf]/i.test(file.type + file.name)
        ? 'HEIC-Fotos kann dieser Browser nicht öffnen. Speichere das Foto als JPG oder füge es am iPhone ein.'
        : `„${file.name}“ lässt sich nicht als Bild öffnen`)
    }
    const width = img.naturalWidth || 1000                        // SVG ohne Größenangabe
    const height = img.naturalHeight || 1000
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    let blob = await toBlob(canvas, 'image/webp')
    if (blob?.type !== 'image/webp') {
      // Safari kann kein WebP schreiben; JPG kennt keine Transparenz, daher weißer Grund
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      blob = await toBlob(canvas, 'image/jpeg')
    }
    if (!blob || blob.size > MAX_BYTES) throw new Error(`„${file.name}“ ist zu groß`)
    return blob
  } finally {
    URL.revokeObjectURL(url)
  }
}
