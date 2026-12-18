import { isolateHistory } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { resolveImage } from '../lib/images'

const invalidImage = 'Vyberte platný obrázek PNG, JPEG, GIF, WebP nebo AVIF.'

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reader.onabort = () => reject(new Error('Obrázek se nepodařilo načíst.'))
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(file)
  })
}

// Extensions and clipboard MIME types aren't sufficient to identify a raster image.
function validHeader(type: string, url: string) {
  const offset = url.indexOf(',') + 1
  const bytes = atob(url.slice(offset, offset + 128))
  switch (type) {
    case 'image/png':
      return bytes.startsWith('\x89PNG\r\n\x1a\n') && bytes.slice(12, 16) === 'IHDR'
    case 'image/jpg':
    case 'image/jpeg':
      return bytes.startsWith('\xff\xd8\xff')
    case 'image/gif':
      return /^GIF8[79]a/.test(bytes)
    case 'image/webp':
      return bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP'
    case 'image/avif':
      return bytes.slice(4, 8) === 'ftyp' && /avi[fs]/.test(bytes.slice(8))
    default:
      return false
  }
}

/** Paste, drop and file selection share a single, undoable local image insertion. */
export async function insertImage(view: EditorView, file: File): Promise<void> {
  const { doc, selection, readOnly } = view.state
  if (readOnly) throw new Error('Dokument je pouze pro čtení.')
  if (file.size > 4 * 1024 * 1024) throw new Error('Obrázek může mít nejvýše 4 MiB.')
  const url = await readImage(file)
  if (!resolveImage(url) || !validHeader(file.type, url)) throw new Error(invalidImage)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      bitmap.close()
    } catch {
      throw new Error(invalidImage)
    }
  }

  // Never apply offsets from a previous document or overwrite intervening edits.
  if (!view.dom.isConnected || view.state.readOnly || view.state.doc !== doc) {
    throw new Error('Dokument se mezitím změnil. Vložte obrázek znovu.')
  }
  const label = file.name
    .replace(/\.[^.]*$/, '')
    .replace(/[[\]\\|`*!<>~_\s]+/g, ' ')
    .trim()
    .slice(0, 120)
  const insert = `![${label || 'obrázek'}](${url})`
  const { from, to } = selection.main
  const stay = view.state.selection.eq(selection)
  view.dispatch({
    changes: { from, to, insert },
    selection: stay ? { anchor: from + insert.length } : undefined,
    annotations: isolateHistory.of('full'),
    userEvent: 'input.image',
    scrollIntoView: stay,
  })
  if (stay) view.focus()
}
