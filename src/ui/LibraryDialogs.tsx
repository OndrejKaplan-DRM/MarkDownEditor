import { useState } from 'react'
import {
  FileText,
  Folder,
  FolderPlus,
  FilePlus2,
  Pencil,
  Copy,
  FolderInput,
  Trash2,
  RotateCcw,
  Search,
} from 'lucide-react'
import { baseName, cleanName, type Note, type Folder as Group, type Library } from '../lib/library'
import { Choice, IconButton, Modal } from './controls'

type Item = Note | Group
export type LibraryDialog =
  | { type: 'search' | 'trash' | 'folder' }
  | { type: 'manage' | 'rename'; item: Item }
  | { type: 'move' | 'destroy'; item: Note }
  | { type: 'removeFolder'; item: Group }

interface Props {
  lib: Library
  dialog: LibraryDialog
  change: (next: LibraryDialog | null) => void
  select: (note: Note) => void
  create: (id: string) => void
  rename: (name: string, item?: Item) => void
  copy: (note: Note) => void
  move: (note: Note, folder: string | null) => void
  trash: (note: Note) => void
  remove: (item: Item) => void
}

function normalized(input: string) {
  return input.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

function SearchPanel({ lib, select }: { lib: Library; select: (note: Note) => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const term = normalized(query.trim())
  const results = lib.notes
    .filter((n) => !n.deleted)
    .map((note) => {
      const folder = lib.folders.find((f) => f.id === note.folder)
      const matched = normalized(note.name).includes(term)
      let line = ''
      if (!matched) {
        line =
          note.text
            .replace(/data:image\/[^)]*/g, '')
            .split('\n')
            .find((l) => normalized(l).includes(term)) || ''
      }
      return { note, matched, detail: line || folder?.name || 'Knihovna', line }
    })
    .filter((r) => r.matched || r.line)
    .sort((a, b) => Number(b.matched) - Number(a.matched))
  return (
    <>
      <div className="search-field">
        <Search />
        <input
          autoComplete="off"
          type="search"
          aria-label="Hledat v knihovně"
          placeholder="Název nebo text dokumentu"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (!results.length) return
            if (e.key === 'Enter') {
              e.preventDefault()
              select(results[index].note)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next =
                (index + (e.key === 'ArrowUp' ? -1 : 1) + results.length) % results.length
              setIndex(next)
              document.getElementById('result-' + next)?.scrollIntoView({ block: 'nearest' })
            }
          }}
        />
      </div>
      <div className="results">
        {results.length ? (
          results.map(({ note, detail }, i) => (
            <button
              key={note.id}
              id={'result-' + i}
              className={index === i ? 'current' : ''}
              onClick={() => select(note)}
            >
              <FileText />
              <span>
                {note.name}
                <small>{detail}</small>
              </span>
            </button>
          ))
        ) : (
          <p className="empty">Nenašel se žádný dokument.</p>
        )}
      </div>
    </>
  )
}

function NameForm({
  initial,
  close,
  submit,
}: {
  initial: string
  close: () => void
  submit: (value: string) => void
}) {
  const [name, setName] = useState(initial)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (cleanName(name)) submit(cleanName(name))
      }}
    >
      <input
        type="text"
        aria-label="Název"
        placeholder="Název"
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="actions">
        <button type="button" onClick={close}>
          Zrušit
        </button>
        <button type="submit" className="primary" disabled={!cleanName(name)}>
          Uložit
        </button>
      </div>
    </form>
  )
}

export function LibraryDialogs({
  dialog,
  change,
  select,
  create,
  rename,
  copy,
  move,
  trash,
  remove,
  lib,
}: Props) {
  const close = () => change(null)
  switch (dialog.type) {
    case 'search':
      return (
        <Modal title="Hledat v knihovně" close={close}>
          <SearchPanel lib={lib} select={select} />
        </Modal>
      )
    case 'folder':
      return (
        <Modal title="Nová složka" close={close}>
          <NameForm initial="" close={close} submit={(name) => rename(name)} />
        </Modal>
      )
    case 'rename': {
      const item = dialog.item
      return (
        <Modal title="Přejmenovat" close={close}>
          <NameForm
            initial={'text' in item ? baseName(item.name) : item.name}
            close={close}
            submit={(name) => rename(name, item)}
          />
        </Modal>
      )
    }
    case 'manage': {
      const item = dialog.item
      return (
        <Modal title={item.name} close={close}>
          <Choice
            icon={Pencil}
            label="Přejmenovat"
            onClick={() => change({ type: 'rename', item })}
          />
          {'text' in item ? (
            <>
              <Choice icon={Copy} label="Vytvořit kopii" onClick={() => copy(item)} />
              <Choice
                icon={FolderInput}
                label="Přesunout do…"
                onClick={() => change({ type: 'move', item })}
              />
              <Choice icon={Trash2} label="Přesunout do koše" danger onClick={() => trash(item)} />
            </>
          ) : (
            <>
              <Choice
                icon={FilePlus2}
                label="Nový dokument ve složce"
                onClick={() => create(item.id)}
              />
              <Choice
                icon={Trash2}
                label="Odstranit složku"
                danger
                onClick={() => change({ type: 'removeFolder', item })}
              />
            </>
          )}
        </Modal>
      )
    }
    case 'move':
      return (
        <Modal title="Přesunout do…" close={close}>
          <Choice label="Knihovna" icon={FolderPlus} onClick={() => move(dialog.item, null)} />
          {lib.folders.map((f) => (
            <Choice
              key={f.id}
              label={f.name}
              icon={Folder}
              onClick={() => move(dialog.item, f.id)}
            />
          ))}
        </Modal>
      )
    case 'trash':
      return (
        <Modal title="Koš" close={close}>
          {lib.notes.some((n) => n.deleted) ? (
            lib.notes
              .filter((n) => n.deleted)
              .map((n) => (
                <div className="trash-row" key={n.id}>
                  <FileText />
                  <span>{n.name}</span>
                  <IconButton
                    icon={RotateCcw}
                    label={'Obnovit ' + n.name}
                    onClick={() => trash(n)}
                  />
                  <IconButton
                    icon={Trash2}
                    label={'Trvale smazat ' + n.name}
                    onClick={() => change({ type: 'destroy', item: n })}
                  />
                </div>
              ))
          ) : (
            <p className="empty">Koš je prázdný.</p>
          )}
        </Modal>
      )
    case 'destroy':
    case 'removeFolder':
      return (
        <Modal title={'Odstranit „' + dialog.item.name + '“?'} close={close}>
          <p>
            {dialog.type === 'destroy'
              ? 'Tento dokument bude trvale smazán z knihovny.'
              : 'Dokumenty ze složky se přesunou do hlavní knihovny.'}
          </p>
          <div className="actions">
            <button onClick={close}>Zrušit</button>
            <button className="primary" onClick={() => remove(dialog.item)}>
              Odstranit
            </button>
          </div>
        </Modal>
      )
  }
}
