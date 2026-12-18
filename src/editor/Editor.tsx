import { useLayoutEffect, useRef, type RefObject } from 'react'
import { EditorState, Compartment } from '@codemirror/state'
import { EditorView, keymap, placeholder, lineNumbers } from '@codemirror/view'
import { redo, history, defaultKeymap, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language'
import { search, searchKeymap } from '@codemirror/search'
import { GFM } from '@lezer/markdown'
import { liveFocus, liveMarkdown } from './live'
import { format } from './commands'
import { insertImage } from './insertImage'
import type { Note } from '../lib/library'

interface Props {
  note: Note
  editor: RefObject<EditorView | null>
  source: boolean
  focus: boolean
  spell: boolean
  typewriter: boolean
  onChange: (id: string, text: string) => void
  onSelect: (len: number) => void
  notify: (message: string) => void
}
const mode = new Compartment()
function options({ source, focus, spell, typewriter }: Props) {
  return [
    EditorView.contentAttributes.of({
      'aria-label': 'Text dokumentu',
      spellcheck: String(spell),
      lang: 'cs',
    }),
    typewriter
      ? [
          EditorView.editorAttributes.of({ class: 'typewriter' }),
          EditorView.updateListener.of(({ view, selectionSet, docChanged, transactions }) => {
            if (!selectionSet && !docChanged) return
            if (
              !view.state.selection.main.empty ||
              transactions.some((tr) => tr.isUserEvent('select.pointer'))
            )
              return
            // A paste can change the line heights after CodeMirror's initial scroll.
            // Center on the measured caret, including wrapped lines.
            view.requestMeasure({
              key: mode,
              read(v) {
                const cursor = v.coordsAtPos(v.state.selection.main.head)
                if (!cursor) return 0
                const area = v.scrollDOM.getBoundingClientRect()
                return (cursor.top + cursor.bottom - area.top - area.bottom) / 2
              },
              write(offset, v) {
                if (Math.abs(offset) > 1) v.scrollDOM.scrollTop += offset
              },
            })
          }),
        ]
      : [],
    source
      ? [
          lineNumbers(),
          syntaxHighlighting(defaultHighlightStyle),
          EditorView.editorAttributes.of({ class: 'source' }),
        ]
      : liveMarkdown({ focus }),
  ]
}
const phrases = {
  Find: 'Najít',
  Replace: 'Nahradit',
  next: 'Další',
  previous: 'Předchozí',
  all: 'Vše',
  'match case': 'Aa',
  regexp: 'Regulární výraz',
  'by word': 'Celá slova',
  replace: 'Nahradit',
  'replace all': 'Nahradit vše',
  close: 'Zavřít',
}
const bindings = [
  { key: 'Mod-Shift-z', run: redo },
  { key: 'Mod-b', run: (view: EditorView) => format(view, 'bold') },
  { key: 'Mod-i', run: (view: EditorView) => format(view, 'italic') },
  { key: 'Mod-Shift-x', run: (view: EditorView) => format(view, 'strike') },
  { key: 'Mod-Shift-k', run: (view: EditorView) => format(view, 'link') },
  { key: 'Mod-e', run: (view: EditorView) => format(view, 'code') },
  ...defaultKeymap.filter((binding) => binding.key !== 'Mod-/'),
  ...historyKeymap,
  ...searchKeymap,
  indentWithTab,
]
export function goToLine(view: EditorView, line: number) {
  const anchor = view.state.doc.line(Math.min(view.state.doc.lines, line)).from
  view.focus()
  view.dispatch({
    selection: { anchor },
    effects: EditorView.scrollIntoView(anchor, { y: 'start', yMargin: 36 }),
  })
}

export function Editor(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const sessions = useRef(new Map<string, { state: EditorState; top: number }>())
  const {
    note: { id },
    editor,
    source,
    focus,
    spell,
    typewriter,
  } = props
  useLayoutEffect(() => {
    latest.current = props
  })

  useLayoutEffect(() => {
    const { note } = latest.current
    const cache = sessions.current
    const saved = cache.get(id)
    const state =
      saved?.state ??
      EditorState.create({
        doc: note.text,
        extensions: [
          liveFocus,
          mode.of(options(latest.current)),
          markdown({ extensions: [GFM] }),
          history(),
          search({ top: true }),
          keymap.of(bindings),
          EditorView.lineWrapping,
          EditorState.phrases.of(phrases),
          placeholder('Začněte psát…'),
          EditorView.domEventHandlers({
            paste(event, view) {
              const file = event.clipboardData?.files[0]
              if (!file?.type.startsWith('image/')) return false
              insertImage(view, file).catch((e) => latest.current.notify(e.message))
              return true
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(id, update.state.doc.toString())
            if (update.selectionSet || update.docChanged)
              latest.current.onSelect(
                update.state.selection.main.to - update.state.selection.main.from,
              )
          }),
        ],
      })
    cache.delete(id)
    const view = new EditorView({ state, parent: host.current! })
    editor.current = view
    view.scrollDOM.scrollTop = saved?.top ?? 0
    latest.current.onSelect(state.selection.main.to - state.selection.main.from)
    if (!note.text) view.focus()
    return () => {
      view.contentDOM.blur()
      cache.set(id, { state: view.state, top: view.scrollDOM.scrollTop })
      if (cache.size > 8) cache.delete(cache.keys().next().value!)
      view.destroy()
      editor.current = null
    }
  }, [id, editor])
  useLayoutEffect(() => {
    const view = editor.current!
    view.dispatch({ effects: mode.reconfigure(options(latest.current)) })
    view.requestMeasure()
  }, [editor, id, source, focus, spell, typewriter])
  return <div className="editor-host" ref={host} />
}
