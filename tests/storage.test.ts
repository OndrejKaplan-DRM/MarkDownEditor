import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { afterEach, describe, expect, it } from 'vitest'
import { addNote, initialLibrary, toggleDeleted, updateNote } from '../src/lib/library'
import { Conflict, connect, type Storage } from '../src/lib/storage'

const sessions: Storage[] = []
async function open(name: string) {
  const storage = await connect(name)
  sessions.push(storage)
  return storage
}
afterEach(() => {
  for (const session of sessions.splice(0)) session.close()
})

describe('local IndexedDB library', () => {
  it('retains note order, current note, settings and trash across sessions', async () => {
    const name = crypto.randomUUID()
    const first = await open(name)
    expect(first.initial).toEqual(initialLibrary())
    const draft = addNote(first.initial, 'writing', 'Novinka.md', '🌲')
    const library = toggleDeleted({ ...draft, theme: 'dark' }, 'north')
    await first.save(library)
    first.close()
    const second = await open(name)
    expect(second.initial).toEqual(library)
  })
  it('serializes overlapping saves so that the last edit wins', async () => {
    const name = crypto.randomUUID()
    const session = await open(name)
    const edits = Array.from({ length: 16 }, (_, i) =>
      updateNote(session.initial, 'north', { text: 'Text ' + i }),
    )
    await Promise.all(edits.map(session.save))
    expect((await open(name)).initial).toEqual(edits.at(-1))
  })
  it('prevents a stale window from overwriting newer edits even on retry', async () => {
    const name = crypto.randomUUID()
    const first = await open(name)
    const stale = await open(name)
    const fresh = updateNote(first.initial, 'north', { text: 'Uloženo' })
    await first.save(fresh)
    await expect(stale.save(stale.initial)).rejects.toBeInstanceOf(Conflict)
    await expect(
      stale.save(updateNote(stale.initial, 'north', { text: 'Kolize' })),
    ).rejects.toBeInstanceOf(Conflict)
    expect((await open(name)).initial).toEqual(fresh)
  })
  it('removes permanently deleted notes from the database, including their text', async () => {
    const name = crypto.randomUUID()
    const session = await open(name)
    const trashed = toggleDeleted(session.initial, 'photo')
    await session.save(trashed)
    const purged = { ...trashed, notes: trashed.notes.filter((note) => !note.deleted) }
    await session.save(purged)
    const db = await openDB(name)
    expect(await db.get('notes', 'photo')).toBeUndefined()
    db.close()
    expect((await open(name)).initial).toEqual(purged)
  })
  it('rejects an incomplete or invalid index without overwriting existing documents', async () => {
    const name = crypto.randomUUID()
    const session = await open(name)
    await session.save(session.initial)
    const db = await openDB(name)
    const index = await db.get('library', 'current')
    await db.put('library', { ...index, order: index.order.slice(1) }, 'current')
    await expect(open(name)).rejects.toThrow('Neúplná knihovna')
    await db.delete('library', 'current')
    await expect(open(name)).rejects.toThrow('Neúplná knihovna')
    expect(await db.get('notes', 'north')).toEqual(session.initial.notes[0])
    db.close()
  })
  it('rejects invalid snapshots atomically and accepts a subsequent valid edit', async () => {
    const name = crypto.randomUUID()
    const session = await open(name)
    const { initial } = session
    await session.save(initial)
    await expect(session.save({ ...initial, notes: initial.notes.slice(1) })).rejects.toThrow(
      'Neúplná knihovna',
    )
    await expect(
      session.save({ ...initial, notes: [...initial.notes, initial.notes[0]] }),
    ).rejects.toThrow('Neúplná knihovna')
    expect((await open(name)).initial).toEqual(initial)
    const updated = updateNote(initial, 'north', { text: 'Opraveno' })
    await session.save(updated)
    expect((await open(name)).initial).toEqual(updated)
  })
})
