import { strToU8, zipSync } from 'fflate'
import { portableMarkdown } from './images'
import { cleanName, type Note, type Library, unique } from './library'

export function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export async function readDocument(file: File) {
  if (!/\.(?:md|txt|markdown|mkd|mdown)$/i.test(file.name))
    throw new Error('Zvolte soubor Markdown nebo TXT.')
  if (file.size > 16 * 1024 * 1024) throw new Error('Soubor je větší než 16 MiB.')
  let content
  try {
    content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    )
  } catch {
    throw new Error('Soubor nelze otevřít. Zkontrolujte kódování UTF-8.')
  }
  if (content.includes('\0')) throw new Error('Soubor není textový.')
  return { name: file.name, content }
}
export function serialize(note: Note) {
  const md = portableMarkdown(note.text)
  return (note.bom ? '\uFEFF' : '') + (note.crlf ? md.replaceAll('\n', '\r\n') : md)
}

/** Rebuild a portable directory of ordinary files, including recoverable items. */
export function archive(lib: Library) {
  const files: Record<string, Uint8Array> = Object.create(null)
  // Reserve directory names before adding files. A live folder called
  // "Koš" must not mix its contents with recoverable notes.
  const paths: string[] = ['Koš']
  const folders = new Map<string, string>()
  for (const folder of lib.folders) {
    const name = unique(cleanName(folder.name) || 'Složka', paths)
    paths.push(name, 'Koš/' + name)
    folders.set(folder.id, name)
  }
  for (const note of lib.notes) {
    const folder = note.folder && folders.get(note.folder)
    const prefix = (note.deleted ? 'Koš/' : '') + (folder ? folder + '/' : '')
    const path = unique(prefix + (cleanName(note.name) || 'Bez názvu.md'), paths)
    paths.push(path)
    files[path] = strToU8(serialize(note))
  }
  return new Uint8Array(zipSync(files))
}
