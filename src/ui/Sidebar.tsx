import { useState } from 'react'
import {
  PanelLeft,
  FilePlus2,
  FolderPlus,
  Folder,
  FolderOpen,
  Search,
  FileText,
  Ellipsis,
  ChevronRight,
  Settings2,
  Trash2,
  Moon,
  Sun,
} from 'lucide-react'
import mark from '../assets/folio.svg?inline'
import { baseName, type Library, type Folder as Group, type Note } from '../lib/library'
import { outline } from '../lib/markdown'
import { IconButton, mod } from './controls'

interface Props {
  lib: Library
  note: Note
  close: () => void
  search: () => void
  newNote: () => void
  newFolder: () => void
  select: (note: Note) => void
  manage: (item: Note | Group) => void
  toggle: (id: string) => void
  jump: (line: number) => void
  trash: () => void
  settings: () => void
  theme: () => void
}
export function Sidebar({
  lib,
  note,
  close,
  search,
  newNote,
  newFolder,
  select,
  manage,
  toggle,
  jump,
  trash,
  settings,
  theme,
}: Props) {
  const [structure, setStructure] = useState(false)
  const deleted = lib.notes.filter((n) => n.deleted).length
  function files(folder: string | null) {
    return lib.notes
      .filter((n) => n.folder === folder && !n.deleted)
      .map((n) => (
        <div
          key={n.id}
          className={'row file' + (folder ? ' nested' : '') + (n.id === note.id ? ' active' : '')}
          onContextMenu={(e) => {
            e.preventDefault()
            manage(n)
          }}
        >
          <button
            aria-current={n.id === note.id ? 'page' : undefined}
            title={n.name}
            onClick={() => select(n)}
          >
            <FileText />
            <span>{baseName(n.name)}</span>
          </button>
          <IconButton
            icon={Ellipsis}
            label={'Možnosti souboru ' + n.name}
            onClick={() => manage(n)}
          />
        </div>
      ))
  }
  return (
    <aside aria-label="Knihovna">
      <header className="brand">
        <img alt="" src={mark} />
        Folio
        <span className="grow" />
        <IconButton icon={PanelLeft} label="Skrýt postranní panel" onClick={close} />
      </header>
      <button className="search" aria-keyshortcuts="Control+k Meta+k" onClick={search}>
        <Search />
        Hledat
        <span className="grow" />
        <kbd aria-hidden="true">{mod} K</kbd>
      </button>
      <div className="tabs">
        <button aria-pressed={!structure} onClick={() => setStructure(false)}>
          Soubory
        </button>
        <button aria-pressed={structure} onClick={() => setStructure(true)}>
          Osnova
        </button>
        <span className="grow" />
        <IconButton
          icon={FilePlus2}
          label="Nový dokument"
          shortcut={mod + ' + Alt + N'}
          onClick={() => {
            setStructure(false)
            newNote()
          }}
        />
        <IconButton
          icon={FolderPlus}
          label="Nová složka"
          onClick={() => {
            setStructure(false)
            newFolder()
          }}
        />
      </div>
      {structure ? (
        <nav className="tree outline" aria-label="Osnova dokumentu">
          {outline(note.text).length === 0 ? (
            <p className="empty">Osnova se zobrazí po přidání nadpisu.</p>
          ) : (
            outline(note.text).map((h) => (
              <button
                key={h.line}
                style={{ paddingLeft: 10 + (h.level - 1) * 14 }}
                onClick={() => jump(h.line)}
              >
                {h.text || 'Bez názvu'}
              </button>
            ))
          )}
        </nav>
      ) : (
        <nav className="tree" aria-label="Soubory">
          {lib.folders.map((f) => (
            <div key={f.id}>
              <div
                className="row folder"
                onContextMenu={(e) => {
                  e.preventDefault()
                  manage(f)
                }}
              >
                <button onClick={() => toggle(f.id)} aria-expanded={!f.closed}>
                  <ChevronRight />
                  {f.closed ? <Folder /> : <FolderOpen />}
                  <span>{f.name}</span>
                </button>
                <IconButton
                  icon={Ellipsis}
                  label={'Možnosti složky ' + f.name}
                  onClick={() => manage(f)}
                />
              </div>
              {!f.closed && <div className="branch">{files(f.id)}</div>}
            </div>
          ))}
          {files(null)}
        </nav>
      )}
      <footer>
        <button onClick={trash}>
          <Trash2 />
          Koš{deleted > 0 && <small>{deleted}</small>}
        </button>
        <div>
          <button onClick={settings}>
            <Settings2 />
            Nastavení
          </button>
          <IconButton
            icon={lib.theme === 'dark' ? Sun : Moon}
            label={lib.theme === 'dark' ? 'Světlý režim' : 'Tmavý režim'}
            onClick={theme}
          />
        </div>
      </footer>
    </aside>
  )
}
