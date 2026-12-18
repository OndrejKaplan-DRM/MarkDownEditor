import { describe, expect, it } from 'vitest'
import {
  addNote,
  baseName,
  cleanName,
  initialLibrary,
  toggleDeleted,
  unique,
  updateNote,
} from '../src/lib/library'

describe('portable names', () => {
  it('strips only a supported final extension', () => {
    expect(baseName('seznam.v1.MARKDOWN')).toBe('seznam.v1')
    expect(baseName('seznam.v1')).toBe('seznam.v1')
  })

  it('normalizes accented names and removes control characters, path separators and trailing dots', () => {
    expect(cleanName('  Za\u0301pis:den/čas\\rok\tA.. ')).toBe('Zápis den čas rok A')
    expect(cleanName('..')).toBe('')
    expect(cleanName('NUL.md')).toBe('_NUL.md')
  })

  it('preserves the extension and complete Unicode characters when shortening long names', () => {
    const name = cleanName('A' + '🌄'.repeat(150) + '.markdown')
    expect(name).toMatch(/^A🌄+\.markdown$/u)
    expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(255)
  })

  it('uses the first available suffix without changing the extension', () => {
    expect(unique('den.md', ['DEN.md', 'den 2.MD', 'den 4.md'])).toBe('den 3.md')
    expect(unique('Dnes', ['Dnes'])).toBe('Dnes 2')
  })
})

describe('library', () => {
  it('opens the destination folder and switches to the new note without mutating the old library', () => {
    const lib = initialLibrary()
    const result = addNote(lib, 'writing', 'Fotokniha.md', '# Dnes', 'new')
    expect(result.notes[0]).toMatchObject({
      name: 'Fotokniha 2.md',
      id: 'new',
      folder: 'writing',
      text: '# Dnes',
    })
    expect(result.current).toBe('new')
    expect(result.folders.find((f) => f.id === 'writing')?.closed).toBe(false)
    expect(lib).toEqual(initialLibrary())
  })

  it('retains the identity of unchanged notes on edit', () => {
    const lib = initialLibrary()
    const result = updateNote(lib, 'north', { text: 'Nový začátek' })
    expect(result.notes[0].text).toBe('Nový začátek')
    expect(result.notes[0]).not.toBe(lib.notes[0])
    expect(result.notes[1]).toBe(lib.notes[1])
  })

  it('gives extension-only files a visible title', () => {
    const lib = addNote(initialLibrary(), null, '.md', 'Obsah')
    expect(lib.notes[0]).toMatchObject({ name: 'Bez názvu.md', text: 'Obsah' })
  })

  it('deletes a background note without changing the selection and reopens its folder on restore', () => {
    const lib = initialLibrary()
    const deleted = toggleDeleted(lib, 'photo')
    expect(deleted.notes.find((n) => n.id === 'photo')?.deleted).toBe(true)
    expect(deleted.current).toBe(lib.current)
    const restored = toggleDeleted(deleted, 'photo')
    expect(restored.current).toBe('photo')
    expect(restored.notes.find((n) => n.id === 'photo')?.deleted).toBe(false)
    expect(restored.folders.find((f) => f.id === 'writing')?.closed).toBe(false)
  })

  it('creates a blank document on deleting the last live note without losing the old draft', () => {
    const lib = initialLibrary()
    const result = lib.notes.reduce((library, note) => toggleDeleted(library, note.id), lib)
    const live = result.notes.filter((note) => !note.deleted)
    expect(live).toHaveLength(1)
    expect(live[0]).toMatchObject({ id: result.current, text: '', folder: null })
    expect(result.notes.find((n) => n.id === 'north')?.text).toBe(lib.notes[0].text)
  })

  it('ignores a stale trash action after permanent removal', () => {
    const lib = initialLibrary()
    expect(toggleDeleted(lib, 'missing')).toBe(lib)
  })
})
