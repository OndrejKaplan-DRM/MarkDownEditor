import { syntaxTree } from '@codemirror/language'
import {
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import { resolveImage } from '../lib/images'
import { Bullet, MarkdownTable, Picture, TaskBox } from './widgets'
import './live.css'

const focusChanged = StateEffect.define<boolean>()
const hasFocus = StateField.define({
  create: () => false,
  update(focused, transaction) {
    for (const effect of transaction.effects) if (effect.is(focusChanged)) return effect.value
    return focused
  },
})

// Keep tracking focus in source mode too. Switching modes does not fire a DOM focus event.
export const liveFocus = [
  hasFocus,
  EditorView.focusChangeEffect.of((_, focused) => focusChanged.of(focused)),
]

const syntax = Decoration.mark({ class: 'md-syntax' })
const hidden = Decoration.replace({})
const bullet = Decoration.replace({ widget: new Bullet() })

function safeLink(destination: string) {
  try {
    const url = new URL(destination)
    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : undefined
  } catch {
    return undefined
  }
}

const openLinks = EditorView.domEventHandlers({
  mousedown(event) {
    if (
      !(event.metaKey || event.ctrlKey) ||
      event.button !== 0 ||
      !(event.target instanceof Element)
    ) {
      return false
    }
    const href = event.target.closest<HTMLElement>('[data-md-url]')?.dataset.mdUrl
    if (!href || !safeLink(href)) return false
    window.open(href, '_blank', 'noopener,noreferrer')
    return true
  },
})

/** Decorations never change the Markdown. Only reveal syntax around active carets. */
function render(state: EditorState): DecorationSet {
  const ranges: Range<Decoration>[] = []
  const lines = new Map<number, Set<string>>()
  const { doc } = state
  const heads = state.field(hasFocus) ? state.selection.ranges.map((range) => range.head) : []
  const active = (from: number, to: number) => heads.some((head) => from <= head && head <= to)

  function addLine(start: number, className: string) {
    if (!lines.has(start)) lines.set(start, new Set())
    lines.get(start)!.add(className)
  }
  function block(from: number, to: number, className: string) {
    const first = doc.lineAt(from).number
    const last = doc.lineAt(to).number
    for (let i = first; i <= last; i++) addLine(doc.line(i).from, className)
  }
  function delimit(from: number, to: number, show: boolean) {
    if (to > from) ranges.push((show ? syntax : hidden).range(from, to))
  }
  function mark(from: number, to: number, className: string, url?: string) {
    if (to <= from) return
    const href = url && safeLink(url)
    const attributes = href
      ? { 'data-md-url': href, title: 'Otevřít odkaz (Ctrl / ⌘ + kliknutí)' }
      : undefined
    ranges.push(Decoration.mark({ class: className, attributes }).range(from, to))
  }

  for (const head of heads) addLine(doc.lineAt(head).from, 'md-current')
  syntaxTree(state).iterate({
    enter(cursor) {
      const { name, from, to } = cursor
      const node = cursor.node
      if (name.startsWith('ATXHeading') || name.startsWith('SetextHeading')) {
        const opening = doc.lineAt(from)
        const show = active(from, to)
        if (name.startsWith('ATX')) {
          addLine(opening.from, 'md-h' + name.at(-1))
          const [start, end] = node.getChildren('HeaderMark')
          const space = doc.sliceString(start.to, opening.to).match(/^[ \t]*/)![0].length
          delimit(start.from, start.to + space, show)
          if (end) delimit(end.from, end.to, show)
        } else {
          const line = doc.lineAt(node.getChild('HeaderMark')!.from)
          block(from, line.from - 1, 'md-h' + name.at(-1))
          if (!show) addLine(line.from, 'md-folded')
          delimit(line.from, line.to, show)
        }
        return
      }
      switch (name) {
        case 'HorizontalRule': {
          const line = doc.lineAt(from)
          if (!active(line.from, line.to)) {
            addLine(line.from, 'md-rule')
            delimit(from, to, false)
          }
          return false
        }
        case 'Blockquote':
          block(from, to, 'md-quote')
          break
        case 'QuoteMark': {
          const line = doc.lineAt(from)
          const space = /[ \t]/.test(doc.sliceString(to, to + 1)) ? 1 : 0
          delimit(from, to + space, active(line.from, line.to))
          break
        }
        case 'ListMark': {
          const line = doc.lineAt(from)
          addLine(line.from, 'md-list')
          const task = node.nextSibling?.getChild('TaskMarker')
          if (task) {
            addLine(line.from, 'md-task')
            const checked = doc.sliceString(task.from + 1, task.to - 1) !== ' '
            if (checked) addLine(line.from, 'md-done')
            const show = active(from, task.to - 1)
            delimit(from, task.from, show)
            if (show) delimit(task.from, task.to, true)
            else
              ranges.push(
                Decoration.replace({ widget: new TaskBox(checked) }).range(task.from, task.to),
              )
          } else if (active(line.from, line.to)) {
            delimit(from, to, true)
          } else if (to - from === 1) {
            ranges.push(bullet.range(from, to))
          } else {
            mark(from, to, 'md-number')
          }
          break
        }
        case 'CodeBlock':
          block(from, to, 'md-code-block')
          return false
        case 'FencedCode': {
          block(from, to, 'md-code-block')
          const [opening, closing] = node.getChildren('CodeMark')
          const first = doc.lineAt(opening.from)
          const last = doc.lineAt(to)
          addLine(first.from, 'md-code-start')
          addLine(last.from, 'md-code-end')
          if (!active(from, to)) {
            addLine(first.from, 'md-folded')
            delimit(opening.from, first.to, false)
            if (closing) {
              addLine(last.from, 'md-folded')
              delimit(closing.from, closing.to, false)
            }
          }
          return false
        }
        case 'StrongEmphasis':
        case 'Emphasis':
        case 'Strikethrough':
        case 'InlineCode': {
          const cls = {
            StrongEmphasis: 'md-strong',
            Emphasis: 'md-em',
            Strikethrough: 'md-strike',
            InlineCode: 'md-code',
          }[name]
          const show = active(from, to)
          const open = node.firstChild!
          const close = node.lastChild!
          delimit(from, open.to, show)
          mark(open.to, close.from, cls)
          delimit(close.from, to, show)
          break
        }
        case 'Image':
        case 'Link':
        case 'Autolink': {
          const url = node.getChild('URL')
          if (!url) return false
          const destination = doc.sliceString(url.from, url.to).replace(/^<(.*)>$/, '$1')
          if (name === 'Autolink') {
            mark(url.from, url.to, 'md-link', destination)
            const show = active(from, to)
            delimit(from, url.from, show)
            delimit(url.to, to, show)
            return false
          }
          const [open, close] = node.getChildren('LinkMark')
          const line = doc.lineAt(from)
          if (name === 'Image') {
            const src = resolveImage(destination)
            if (!src || to > line.to || active(from + 1, to - 1)) return false
            const alt = doc.sliceString(open.to, close.from)
            const widget = new Picture(src, alt, destination === 'folio:sever')
            if (from === line.from && to === line.to) addLine(from, 'md-image-line')
            ranges.push(Decoration.replace({ widget }).range(from, to))
            return false
          }
          if (open.to === close.from) return false
          const show = active(from, to)
          delimit(from, open.to, show)
          mark(open.to, close.from, 'md-link', destination)
          delimit(close.from, to, show)
          break
        }
        case 'URL':
          if (node.parent?.name !== 'Link') mark(from, to, 'md-link', doc.sliceString(from, to))
          break
        case 'Table': {
          if (node.parent?.name !== 'Document' || active(from + 1, to - 1)) {
            block(from, to, 'md-table-source')
          } else {
            const widget = new MarkdownTable(node, doc.sliceString(from, to))
            ranges.push(Decoration.replace({ widget, block: true }).range(from, to))
          }
          return false
        }
        case 'HTMLBlock':
        case 'HTMLTag':
        case 'LinkReference':
          return false
      }
    },
  })

  let start = 0
  for (const text of doc.iterLines()) {
    if (!text && !lines.get(start)?.has('md-code-block')) addLine(start, 'md-blank')
    start += text.length + 1
  }
  for (const [from, classes] of lines) {
    ranges.push(Decoration.line({ class: [...classes].join(' ') }).range(from))
  }
  return Decoration.set(ranges, true)
}

// A direct decoration source lets CodeMirror measure multi-line replacements (tables).
const markdownView = StateField.define({
  create: render,
  update(decorations, transaction) {
    const { state, startState } = transaction
    if (
      transaction.docChanged ||
      transaction.selection ||
      syntaxTree(state) !== syntaxTree(startState) ||
      state.field(hasFocus) !== startState.field(hasFocus)
    )
      return render(state)
    return decorations
  },
  provide: (field) => EditorView.decorations.from(field),
})

export function liveMarkdown(options: { focus: boolean }): Extension {
  return [
    liveFocus,
    markdownView,
    openLinks,
    EditorView.editorAttributes.of({ class: options.focus ? 'md-live md-focus' : 'md-live' }),
  ]
}
