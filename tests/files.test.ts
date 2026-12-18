import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { archive, readDocument, serialize } from '../src/lib/files'
import { addNote, initialLibrary, type Library } from '../src/lib/library'

describe('opening local files', () => {
  it.each(['md', 'MD', 'txt', 'markdown', 'mdown', 'mkd'])(
    'round-trips UTF-8 BOM, CRLF and unknown syntax in .%s',
    async (ext) => {
      const source = '\uFEFF# Měsíc\r\n\r\n::: text 🌕\r\n'
      const file = new File([source], 'deník.' + ext)
      const { name, content } = await readDocument(file)
      const note = addNote(initialLibrary(), null, name, content).notes[0]
      expect(note.text).toBe('# Měsíc\n\n::: text 🌕\n')
      expect(serialize(note)).toBe(source)
    },
  )
  it('preserves empty files and files with no trailing newline', async () => {
    for (const text of ['', 'Úkol bez konce řádku']) {
      const { name, content } = await readDocument(new File([text], 'text.md'))
      expect(serialize(addNote(initialLibrary(), null, name, content).notes[0])).toBe(text)
    }
  })
  it('rejects unsupported names, binary content and invalid UTF-8', async () => {
    await expect(readDocument(new File(['# ok'], 'text.md.svg'))).rejects.toThrow('Markdown')
    await expect(readDocument(new File(['\0'], 'bin.md'))).rejects.toThrow('textový')
    await expect(readDocument(new File([new Uint8Array([0xff])], 'bad.md'))).rejects.toThrow(
      'UTF-8',
    )
  })
  it('checks size before attempting to open a large file', async () => {
    const file = new File([], 'large.md')
    Object.defineProperty(file, 'size', { value: 16 * 1024 * 1024 + 1 })
    await expect(readDocument(file)).rejects.toThrow('16')
  })
})

describe('offline ZIP export', () => {
  it('embeds the built-in illustration without changing the original note', () => {
    const lib = initialLibrary()
    const zip = unzipSync(archive(lib))
    const sample = new TextDecoder().decode(zip['Deník/Cesta na sever.md'])
    expect(Object.keys(zip)).toHaveLength(lib.notes.length)
    expect(sample.includes('](data:image/webp;base64,')).toBe(true)
    expect(lib.notes[0].text).toContain('](folio:sever)')
  })
  it('keeps deleted notes separate and disambiguates folder, path and filename collisions', () => {
    const lib: Library = {
      ...initialLibrary(),
      current: 'a',
      folders: [
        { id: 'one', name: 'Koš' },
        { id: 'two', name: '..' },
        { id: 'three', name: 'List.md' },
      ],
      notes: [
        { id: 'a', name: 'Sešit.md', text: 'a', folder: 'one' },
        { id: 'b', name: 'Sešit.md', text: 'b', folder: null, deleted: true },
        { id: 'c', name: '../..\\test.md', text: 'c', folder: 'two' },
        { id: 'd', name: 'Název.md', text: 'd', folder: 'three' },
        { id: 'e', name: 'List.md', text: 'e', folder: null },
        { id: 'f', name: 'LIST.MD', text: 'f', folder: null },
      ],
    }
    const zip = unzipSync(archive(lib))
    const paths = Object.keys(zip).map((path) => path.toLowerCase())
    expect(new Set(paths).size).toBe(lib.notes.length)
    expect(new TextDecoder().decode(zip['Koš/Sešit.md'])).toBe('b')
    for (const path of paths) {
      expect(path.split('/')).not.toContain('')
      expect(path.split('/')).not.toContain('..')
      expect(path).not.toContain('\\')
      expect(paths.some((other) => other.startsWith(path + '/'))).toBe(false)
    }
    expect(
      Object.values(zip)
        .map((data) => new TextDecoder().decode(data))
        .sort(),
    ).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })
})
