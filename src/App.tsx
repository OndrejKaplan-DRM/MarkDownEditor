import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useDeferredValue,
  type CSSProperties,
} from 'react'
import {
  Archive,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CodeXml,
  Ellipsis,
  FileCode,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  Maximize,
  Minimize,
  PanelLeft,
  Printer,
  Save,
  SaveAll,
  Search,
  Settings2,
  TextCursorInput,
  Trash2,
  Type,
  Keyboard,
  X,
} from 'lucide-react'
import type { EditorView } from '@codemirror/view'
import { openSearchPanel } from '@codemirror/search'
import { Editor, goToLine } from './editor/Editor'
import { format, type FormatAction } from './editor/commands'
import { insertImage } from './editor/insertImage'
import { Sidebar } from './ui/Sidebar'
import { Format } from './ui/Format'
import { Preferences, Shortcuts } from './ui/Preferences'
import { LibraryDialogs, type LibraryDialog } from './ui/LibraryDialogs'
import { Choice, IconButton, Modal, mod } from './ui/controls'
import { useWorkspace } from './ui/useWorkspace'
import {
  addNote,
  baseName,
  unique,
  updateNote,
  toggleDeleted,
  type Note,
  type Folder as Group,
} from './lib/library'
import { archive, download, readDocument, serialize } from './lib/files'
import { portableMarkdown } from './lib/images'
import { stats, toHtml, printDocument } from './lib/markdown'
import type { Storage } from './lib/storage'
import notices from '../THIRD_PARTY_NOTICES.md?raw'

const mobile = matchMedia('(max-width: 760px)')
const desktop = window.folioDesktop
type Dialog = LibraryDialog | { type: 'settings' | 'keys' | 'about' | 'licenses' }
type Menu = 'format' | 'more' | null

function wordsLabel(n: number) {
  return n === 1 ? 'slovo' : n >= 2 && n <= 4 ? 'slova' : 'slov'
}
function titleFor(name: string) {
  return baseName(name) || 'Bez názvu'
}
export default function App({ storage }: { storage: Storage | null }) {
  const { lib, setLib, saved, warning } = useWorkspace(storage)
  const [sidebar, setSidebar] = useState(!mobile.matches)
  const [source, setSource] = useState(false)
  const [focus, setFocus] = useState(false)
  const [selection, setSelection] = useState(0)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [menu, setMenu] = useState<Menu>(null)
  const [notice, setNotice] = useState('')
  const timeout = useRef<number>(0)
  const editor = useRef<EditorView | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const picture = useRef<HTMLInputElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const handles = useRef(new Map<string, string>())
  const note = lib.notes.find((n) => n.id === lib.current)!
  const folder = lib.folders.find((f) => f.id === note.folder)
  const { words, characters, minutes } = stats(useDeferredValue(note.text))
  const visible = sidebar && !focus

  useEffect(() => {
    document.title = note.name + ' – Folio'
  }, [note.name])
  useEffect(() => {
    function resize() {
      setSidebar(!mobile.matches)
    }
    mobile.addEventListener('change', resize)
    return () => mobile.removeEventListener('change', resize)
  }, [])
  useEffect(() => {
    if (!menu) return
    function outside(e: Event) {
      if (!popup.current?.contains(e.target as Node)) setMenu(null)
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('focusin', outside)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('focusin', outside)
    }
  }, [menu])

  function notify(message: string) {
    clearTimeout(timeout.current)
    setNotice(message)
    timeout.current = window.setTimeout(() => setNotice(''), 3500)
  }
  function show(next: Dialog | null) {
    setMenu(null)
    setDialog(next)
  }
  const done = useCallback(() => {
    setMenu(null)
    setDialog(null)
    if (mobile.matches) setSidebar(false)
  }, [])
  function select(item: Note) {
    setLib((l) => ({
      ...l,
      current: item.id,
      folders: l.folders.map((f) => (f.id === item.folder ? { ...f, closed: false } : f)),
    }))
    done()
  }
  function create(folderId: string | null = note.folder) {
    const id = crypto.randomUUID()
    setLib((l) => addNote(l, folderId, 'Bez názvu.md', '', id))
    done()
  }
  function distinct(name: string, folderId: string | null, except?: string) {
    return unique(
      name,
      lib.notes.filter((n) => n.id !== except && n.folder === folderId).map((n) => n.name),
    )
  }
  function rename(name: string, item?: Note | Group) {
    if (item && 'text' in item) {
      const ext = item.name.slice(baseName(item.name).length) || '.md'
      const next = distinct(baseName(name) + ext, item.folder, item.id)
      if (next !== item.name) handles.current.delete(item.id)
      setLib((l) => updateNote(l, item.id, { name: next }))
    } else {
      const next = unique(
        name,
        lib.folders.filter((f) => f.id !== item?.id).map((f) => f.name),
      )
      const id = crypto.randomUUID()
      setLib((l) => ({
        ...l,
        folders: item
          ? l.folders.map((f) => (f.id === item.id ? { ...f, name: next } : f))
          : [...l.folders, { name: next, id }],
      }))
    }
    show(null)
  }
  function remove(item: Note | Group) {
    if ('text' in item) {
      handles.current.delete(item.id)
      setLib((l) => ({ ...l, notes: l.notes.filter((n) => n.id !== item.id) }))
    } else {
      const names = lib.notes.filter((n) => n.folder === null).map((n) => n.name)
      const notes = lib.notes.map((n) => {
        if (n.folder !== item.id) return n
        const name = unique(n.name, names)
        names.push(name)
        return { ...n, folder: null, name }
      })
      setLib({ ...lib, notes, folders: lib.folders.filter((f) => f.id !== item.id) })
    }
    show(null)
  }
  function move(item: Note, folderId: string | null) {
    const name = distinct(item.name, folderId, item.id)
    setLib((l) => ({
      ...updateNote(l, item.id, { folder: folderId, name }),
      folders: l.folders.map((f) => (f.id === folderId ? { ...f, closed: false } : f)),
    }))
    show(null)
  }
  function trash(item: Note) {
    setLib((l) => toggleDeleted(l, item.id))
    show(null)
    notify(item.deleted ? 'Dokument obnoven' : 'Dokument přesunut do koše')
  }
  const importFile = useCallback(
    (file: Omit<DesktopDocument, 'token'> & { token?: string }) => {
      const id = crypto.randomUUID()
      if (file.token) handles.current.set(id, file.token)
      setLib((l) => addNote(l, null, file.name, file.content, id))
      done()
    },
    [done, setLib],
  )
  useEffect(() => desktop?.onOpen(importFile), [importFile])

  async function open() {
    done()
    if (!desktop) {
      input.current?.click()
      return
    }
    try {
      const file = await desktop.open()
      if (file) importFile(file)
    } catch {
      notify('Soubor se nepodařilo otevřít.')
    }
  }
  async function load(file: File, image = false) {
    try {
      if (image) await insertImage(editor.current!, file)
      else importFile(await readDocument(file))
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Načtení se nezdařilo.')
    }
  }
  async function save(as = false) {
    setMenu(null)
    try {
      if (!desktop) {
        download(serialize(note), note.name, 'text/markdown;charset=utf-8')
        return
      }
      const result = await desktop.save({
        token: as ? undefined : handles.current.get(note.id),
        name: note.name,
        content: portableMarkdown(note.text),
      })
      if (result) {
        handles.current.set(note.id, result.token)
        const name = distinct(result.name, note.folder, note.id)
        setLib((l) => updateNote(l, note.id, { name }))
        notify('Uloženo na disk jako ' + result.name)
      }
    } catch {
      notify('Soubor se nepodařilo uložit.')
    }
  }
  function backup() {
    show(null)
    try {
      download(archive(lib), 'Folio.zip', 'application/zip')
    } catch {
      notify('Zálohu se nepodařilo vytvořit. Uložte dokumenty jednotlivě.')
    }
  }
  function print() {
    setMenu(null)
    printDocument(note.text, titleFor(note.name)).catch(() => notify('Tisk se nepodařilo spustit.'))
  }
  function find() {
    setMenu(null)
    openSearchPanel(editor.current!)
  }
  function toggleSource() {
    setSource((v) => !v)
    setMenu(null)
    editor.current?.focus()
  }
  function toggleFocus() {
    setMenu(null)
    setFocus((v) => !v)
    editor.current?.focus()
  }
  function run(action: FormatAction) {
    setMenu(null)
    if (action === 'image') picture.current?.click()
    else format(editor.current!, action)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || dialog) return
      if (e.key === 'Escape') {
        if (menu) {
          setMenu(null)
          editor.current?.focus()
        } else if (focus) setFocus(false)
        else if (mobile.matches) setSidebar(false)
        return
      }
      if (!(e.ctrlKey || e.metaKey) || e.getModifierState('AltGraph')) return
      const k = e.key.toLowerCase()
      if (k === 's') void save(e.shiftKey)
      else if (k === 'o') void open()
      else if (k === 'p') print()
      else if (k === 'k' && !e.shiftKey) show({ type: 'search' })
      else if (k === 'f' && e.shiftKey) toggleFocus()
      else if (k === 'f') find()
      else if (k === '/' || e.code === 'Slash') toggleSource()
      else if (k === 'n' && (e.altKey || desktop)) create()
      else if (k === ',') show({ type: 'settings' })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  function overlay(state: Dialog) {
    const close = () => show(null)
    switch (state.type) {
      case 'settings':
        return (
          <Modal title="Nastavení" close={close}>
            <Preferences
              lib={lib}
              set={(patch) => setLib((l) => ({ ...l, ...patch }))}
              backup={backup}
              keys={() => show({ type: 'keys' })}
              help={() => show({ type: 'about' })}
            />
          </Modal>
        )
      case 'keys':
        return (
          <Modal title="Klávesové zkratky" close={close}>
            <Shortcuts />
          </Modal>
        )
      case 'licenses':
        return (
          <Modal title="Licence knihoven" close={close}>
            <pre>{notices}</pre>
          </Modal>
        )
      case 'about':
        return (
          <Modal title="Folio 1.0" close={close}>
            <p>
              Dokumenty se automaticky ukládají do místní knihovny na tomto zařízení. Na disk je
              uložíte pomocí {mod} + S. Před vymazáním dat aplikace si stáhněte zálohu.
            </p>
            <p>Folio funguje bez účtu i bez připojení. Neodesílá obsah dokumentů na server.</p>
            <button className="text-link" onClick={() => show({ type: 'licenses' })}>
              Licence knihoven
            </button>
          </Modal>
        )
      default:
        return (
          <LibraryDialogs
            lib={lib}
            change={show}
            dialog={state}
            select={select}
            create={create}
            rename={rename}
            move={move}
            trash={trash}
            remove={remove}
            copy={(n) => {
              const id = crypto.randomUUID()
              setLib((l) => addNote(l, n.folder, baseName(n.name) + ' – kopie.md', n.text, id))
              done()
            }}
          />
        )
    }
  }
  return (
    <div
      data-theme={lib.theme}
      data-font={lib.font}
      className={'workspace' + (focus ? ' focus' : '') + (visible ? ' expanded' : '')}
      style={
        { '--size': lib.size + 'px', '--measure': lib.wide ? '940px' : '730px' } as CSSProperties
      }
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDropCapture={(e) => {
        const file = e.dataTransfer.files[0]
        if (!file) return
        e.stopPropagation()
        e.preventDefault()
        if (dialog) return
        const image = file.type.startsWith('image/')
        if (image && editor.current) {
          const view = editor.current
          const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
          if (pos !== null) view.dispatch({ selection: { anchor: pos } })
        }
        void load(file, image)
      }}
    >
      <input
        hidden
        ref={input}
        type="file"
        accept=".md,.markdown,.txt,.mdown,.mkd"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void load(f)
          e.target.value = ''
        }}
      />
      <input
        hidden
        ref={picture}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void load(f, true)
          e.target.value = ''
        }}
      />
      {visible && (
        <>
          <button
            className="scrim"
            aria-label="Zavřít knihovnu"
            onClick={() => setSidebar(false)}
          />
          <Sidebar
            lib={lib}
            note={note}
            close={() => setSidebar(false)}
            select={select}
            manage={(item) => show({ type: 'manage', item })}
            search={() => show({ type: 'search' })}
            newNote={() => create()}
            newFolder={() => show({ type: 'folder' })}
            toggle={(id) =>
              setLib((l) => ({
                ...l,
                folders: l.folders.map((f) => (f.id === id ? { ...f, closed: !f.closed } : f)),
              }))
            }
            jump={(line) => {
              goToLine(editor.current!, line)
              done()
            }}
            settings={() => show({ type: 'settings' })}
            trash={() => show({ type: 'trash' })}
            theme={() => setLib((l) => ({ ...l, theme: l.theme === 'dark' ? 'light' : 'dark' }))}
          />
        </>
      )}
      <main>
        <header className="top">
          {!visible && !focus && (
            <IconButton
              icon={PanelLeft}
              label="Zobrazit postranní panel"
              onClick={() => setSidebar(true)}
            />
          )}
          <div className="path">
            {folder && (
              <>
                <Folder />
                <span>{folder.name}</span>
                <ChevronRight />
              </>
            )}
            {!folder && <FileText />}
            <button title="Možnosti dokumentu" onClick={() => show({ type: 'manage', item: note })}>
              <span>{note.name}</span>
              <ChevronDown />
            </button>
          </div>
          <span className="grow" />
          <div className="tools" ref={popup}>
            <IconButton
              icon={Type}
              label="Formátování"
              aria-expanded={menu === 'format'}
              onClick={() => setMenu(menu === 'format' ? null : 'format')}
            />
            <IconButton
              icon={CodeXml}
              label="Zdrojový kód"
              shortcut={mod + ' + /'}
              aria-pressed={source}
              onClick={toggleSource}
            />
            <IconButton
              icon={focus ? Minimize : Maximize}
              label="Režim soustředění"
              shortcut={mod + ' + Shift + F'}
              aria-pressed={focus}
              onClick={toggleFocus}
            />
            <i />
            <IconButton
              icon={Ellipsis}
              label="Další možnosti"
              aria-expanded={menu === 'more'}
              onClick={() => setMenu(menu === 'more' ? null : 'more')}
            />
            {menu === 'format' && (
              <div className="popup format-popup">
                <Format run={run} />
              </div>
            )}
            {menu === 'more' && (
              <div className="popup more">
                <Choice
                  label="Nový dokument"
                  icon={FilePlus2}
                  onClick={() => create()}
                  shortcut={mod + ' Alt N'}
                />
                <Choice
                  label="Otevřít soubor…"
                  icon={FolderOpen}
                  onClick={() => void open()}
                  shortcut={mod + ' O'}
                />
                <Choice
                  label="Uložit na disk"
                  icon={Save}
                  onClick={() => void save()}
                  shortcut={mod + ' S'}
                />
                {desktop && (
                  <Choice
                    label="Uložit jako…"
                    icon={SaveAll}
                    onClick={() => void save(true)}
                    shortcut={mod + ' ⇧ S'}
                  />
                )}
                <hr />
                <Choice
                  label="Najít a nahradit"
                  icon={Search}
                  onClick={find}
                  shortcut={mod + ' F'}
                />
                <Choice
                  label="Přejmenovat"
                  icon={TextCursorInput}
                  onClick={() => show({ type: 'rename', item: note })}
                />
                <Choice label="Přesunout do koše" icon={Trash2} onClick={() => trash(note)} />
                <hr />
                <Choice
                  label="Exportovat HTML"
                  icon={FileCode}
                  onClick={() => {
                    setMenu(null)
                    download(
                      toHtml(note.text, titleFor(note.name)),
                      titleFor(note.name) + '.html',
                      'text/html',
                    )
                  }}
                />
                <Choice label="Tisk a PDF…" icon={Printer} onClick={print} shortcut={mod + ' P'} />
                <Choice label="Zálohovat knihovnu" icon={Archive} onClick={backup} />
                <hr />
                <Choice
                  label="Klávesové zkratky"
                  icon={Keyboard}
                  onClick={() => show({ type: 'keys' })}
                />
                <Choice
                  label="Nastavení"
                  icon={Settings2}
                  onClick={() => show({ type: 'settings' })}
                />
              </div>
            )}
          </div>
        </header>
        {warning && (
          <div className="warning" role="alert">
            {warning}
            <button onClick={backup}>Stáhnout zálohu</button>
          </div>
        )}
        <Editor
          note={note}
          editor={editor}
          focus={focus}
          source={source}
          spell={lib.spell}
          typewriter={lib.typewriter}
          notify={notify}
          onSelect={setSelection}
          onChange={(id, text) => setLib((l) => updateNote(l, id, { text }))}
        />
        <footer className="status">
          <span title="Automatické ukládání do místní knihovny">
            <CheckCheck />
            {warning ? 'Neuloženo' : saved ? 'Uloženo místně' : 'Ukládání…'}
          </span>
          <span className="grow" />
          <div className="stats">
            {selection > 0 && <span>{selection} ve výběru</span>}
            <span>
              {words} {wordsLabel(words)}
            </span>
            <span>
              {characters}{' '}
              {characters === 1 ? 'znak' : characters >= 2 && characters <= 4 ? 'znaky' : 'znaků'}
            </span>
            <span>{minutes} min čtení</span>
          </div>
        </footer>
      </main>
      {dialog && (
        <div key={dialog.type} className="overlay">
          {overlay(dialog)}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
          <IconButton label="Zavřít" icon={X} onClick={() => setNotice('')} />
        </div>
      )}
    </div>
  )
}
