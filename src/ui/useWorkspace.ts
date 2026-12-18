import { useState, useLayoutEffect } from 'react'
import { Conflict, type Storage } from '../lib/storage'
import { initialLibrary } from '../lib/library'

export function useWorkspace(storage: Storage | null) {
  const [lib, setLib] = useState(() => storage?.initial ?? initialLibrary())
  const [warning, warn] = useState('')
  const [saved, setSaved] = useState(lib)
  useLayoutEffect(() => {
    if (!storage) {
      warn('Místní úložiště není dostupné. Dokumenty ukládejte na disk.')
      return
    }
    if (lib === storage.initial) return
    let current = true
    storage
      .save(lib)
      .then(() => {
        if (!current) return
        warn('')
        setSaved(lib)
      })
      .catch((error) => {
        if (current)
          warn(
            error instanceof Conflict
              ? 'Knihovna se změnila v jiném okně. Stáhněte zálohu a obnovte stránku.'
              : 'Uložení do knihovny selhalo. Stáhněte si zálohu.',
          )
      })
    return () => {
      current = false
    }
  }, [lib, storage])
  useLayoutEffect(() => {
    if (lib === saved) return
    function confirm(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', confirm)
    return () => window.removeEventListener('beforeunload', confirm)
  }, [saved, lib])
  return { lib, setLib, warning, saved: lib === saved }
}
