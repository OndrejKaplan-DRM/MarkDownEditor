import { openDB, type DBSchema } from 'idb'
import { initialLibrary, type Library, type Note } from './library'
type Index = Omit<Library, 'notes'> & { order: string[]; revision: number }
interface FolioDB extends DBSchema {
  library: { key: string; value: Index }
  notes: { key: string; value: Note }
}

export class Conflict extends Error {}
/** Single-writer optimistic lock. Another window must never silently overwrite a draft. */
export async function connect(name = 'folio-workspace') {
  const db = await openDB<FolioDB>(name, 1, {
    upgrade(db) {
      db.createObjectStore('library')
      db.createObjectStore('notes', { keyPath: 'id' })
    },
  })
  const tx = db.transaction(['library', 'notes'])
  const [index, all] = await Promise.all([
    tx.objectStore('library').get('current'),
    tx.objectStore('notes').getAll(),
  ])
  let previous: Library | undefined
  let revision = 0
  if (index) {
    const { order, revision: currentRevision, ...rest } = index
    const notes = new Map(all.map((n) => [n.id, n]))
    if (
      !notes.has(rest.current) ||
      notes.get(rest.current)?.deleted ||
      !Array.isArray(order) ||
      order.length !== notes.size ||
      new Set(order).size !== notes.size ||
      order.some((id) => !notes.has(id))
    ) {
      db.close()
      throw new Error('Neúplná knihovna')
    }
    revision = currentRevision
    previous = { ...rest, notes: order.map((id) => notes.get(id)!) }
  } else if (all.length) {
    // Missing metadata is not a new library. Leave the existing drafts intact.
    db.close()
    throw new Error('Neúplná knihovna')
  }
  // Serialize writes, retaining references so that only changed documents are cloned.
  let pending = Promise.resolve()
  const save = (value: Library) => {
    const task = pending.then(async () => {
      if (previous === value) return
      const { notes, ...meta } = value
      const order = notes.map((n) => n.id)
      if (
        new Set(order).size !== notes.length ||
        !notes.some((n) => n.id === meta.current && !n.deleted)
      ) {
        throw new Error('Neúplná knihovna')
      }
      const tx = db.transaction(['library', 'notes'], 'readwrite')
      const library = tx.objectStore('library')
      const actual = await library.get('current')
      if ((actual?.revision ?? 0) !== revision) throw new Conflict()
      const records = tx.objectStore('notes')
      const changes: Promise<unknown>[] = []
      const old = new Map(previous?.notes.map((n) => [n.id, n]))
      for (const note of notes) {
        if (note !== old.get(note.id)) changes.push(records.put(note))
        old.delete(note.id)
      }
      for (const id of old.keys()) changes.push(records.delete(id))
      changes.push(library.put({ ...meta, order, revision: revision + 1 }, 'current'))
      await Promise.all([...changes, tx.done])
      revision++
      previous = value
    })
    pending = task.catch(() => {})
    return task
  }
  return { initial: previous ?? initialLibrary(), save, close: () => db.close() }
}
export type Storage = Awaited<ReturnType<typeof connect>>
