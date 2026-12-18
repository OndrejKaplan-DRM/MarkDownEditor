import { isolateHistory } from '@codemirror/commands'
import { syntaxTree } from '@codemirror/language'
import type { ChangeSpec, EditorState, Line, TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'

const inlineStyles = {
  bold: { node: 'StrongEmphasis', marker: '**', prompt: 'tučně' },
  italic: { node: 'Emphasis', marker: '*', prompt: 'kurzíva' },
  strike: { node: 'Strikethrough', marker: '~~', prompt: 'přeškrtnutý text' },
  code: { node: 'InlineCode', marker: '`', prompt: 'kód' },
}

type InlineAction = keyof typeof inlineStyles
type LineAction =
  'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'paragraph' | 'quote' | 'bullet' | 'ordered' | 'task'
export type FormatAction = InlineAction | LineAction | 'link' | 'image' | 'rule' | 'fence' | 'table'

type Span = { from: number; to: number }

// Map both ends inside inserted delimiters, keeping backward selections backward.
function edit(state: EditorState, spec: ChangeSpec): TransactionSpec {
  const { from, to, anchor } = state.selection.main
  const changes = state.changes(spec)
  const start = changes.mapPos(from, 1)
  const end = Math.max(start, changes.mapPos(to, -1))
  const selection = anchor === from ? { anchor: start, head: end } : { anchor: end, head: start }
  return { changes, selection }
}

function selectedLines(state: EditorState) {
  const { from, to } = state.selection.main
  const start = state.doc.lineAt(from).number
  // Selecting through a newline doesn't select the first character on the next line.
  const end = state.doc.lineAt(Math.max(from, to - 1)).number
  return Array.from({ length: end - start + 1 }, (_, index) => state.doc.line(start + index))
}

const prefixPattern = /^(?:#{1,6}(?:\s+|$)|>\s?|(?:[-+*]|\d{1,9}[.)])\s+(?:\[[xX ]\](?:\s+|$))?)/

function linePrefix(line: Line) {
  const text = line.text.trimStart()
  const from = line.to - text.length
  const marker = prefixPattern.exec(text)?.[0] ?? ''
  let kind: string = 'paragraph'
  if (marker.startsWith('#')) kind = 'h' + marker.trim().length
  else if (marker.startsWith('>')) kind = 'quote'
  else if (marker.includes('[')) kind = 'task'
  else if (/^\d/.test(marker)) kind = 'ordered'
  else if (marker) kind = 'bullet'
  return { from, to: from + marker.length, kind, marker }
}

function contentStart(line: Line) {
  let text = line.text.trimStart()
  // Keep nested markers such as "> - [x] " intact.
  while (prefixPattern.test(text)) text = text.replace(prefixPattern, '').trimStart()
  return line.to - text.length
}

function changeLines(state: EditorState, action: LineAction) {
  const lines = selectedLines(state)
  const prefixes = lines.filter((line) => lines.length === 1 || line.text.trim()).map(linePrefix)
  const clear = action === 'paragraph' || prefixes.every((prefix) => prefix.kind === action)
  return edit(
    state,
    prefixes.map(({ from, to, kind, marker }, index) => {
      let insert = ''
      if (!clear) {
        switch (action) {
          case 'ordered':
            insert = `${index + 1}. `
            break
          case 'bullet':
            insert = '- '
            break
          case 'task':
            insert = kind === 'task' ? marker : '- [ ] '
            break
          case 'quote':
            insert = '> '
            break
          default:
            insert = '#'.repeat(Number(action[1])) + ' '
        }
      }
      return { from, to, insert }
    }),
  )
}

// Using the Markdown tree keeps * and ** distinct even in nested ***text***.
function enclosing(state: EditorState, { from, to }: Span, name: string) {
  const tree = syntaxTree(state)
  for (const side of [1, -1] as const) {
    let node: SyntaxNode | null = tree.resolve(from, side)
    while (node) {
      if (node.name === name && node.to >= to) return node
      if (node.name === 'Emphasis' && name === 'StrongEmphasis' && node.to >= to) {
        const bold = node.getChild(name)
        if (bold && bold.from === node.firstChild?.to && bold.to === node.lastChild?.from) {
          return bold
        }
      }
      node = node.parent
    }
  }
}

function unwrap(state: EditorState, node: SyntaxNode): ChangeSpec {
  const first = node.firstChild
  const last = node.lastChild
  if (!first || !last) return []
  let from = first.to
  let to = last.from
  if (node.name === 'InlineCode') {
    const value = state.sliceDoc(from, to)
    // CommonMark ignores a single padding space on either side of code.
    if (value.startsWith(' ') && value.endsWith(' ') && value.trim()) {
      from++
      to--
    }
  }
  return [
    { from: node.from, to: from },
    { from: to, to: node.to },
  ]
}

function backticks(value: string, minimum: number) {
  let length = minimum
  for (const match of value.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1)
  return '`'.repeat(length)
}

function inline(state: EditorState, action: InlineAction) {
  const { node, marker, prompt } = inlineStyles[action]
  const range = state.selection.main
  const active = enclosing(state, range, node)
  if (active) return edit(state, unwrap(state, active))

  if (range.empty) {
    const anchor = range.from + marker.length
    return {
      changes: { from: range.from, insert: marker + prompt + marker },
      selection: { anchor, head: anchor + prompt.length },
    }
  }

  // Wrap each line independently so that blank lines, list markers and heading
  // markers stay valid Markdown. Keep whitespace outside emphasis delimiters.
  const parts = selectedLines(state).flatMap((line) => {
    const start = Math.max(contentStart(line), range.from)
    const end = Math.min(line.to, range.to)
    if (start >= end) return []
    const raw = state.sliceDoc(start, end)
    const text = raw.trim()
    if (!text) return []
    const from = start + raw.indexOf(text)
    const to = from + text.length
    const span = enclosing(state, { from, to }, node)
    return [{ from, to, text, span }]
  })
  const clear = parts.every((part) => part.span)
  return edit(
    state,
    parts.map(({ from, to, text, span }) => {
      if (span) return clear ? unwrap(state, span) : []
      const mark = action === 'code' ? backticks(text, 1) : marker
      const pad = action === 'code' && /^`|`$/.test(text) ? ' ' : ''
      return [
        { from, insert: mark + pad },
        { from: to, insert: pad + mark },
      ]
    }),
  )
}

function link(state: EditorState, image: boolean) {
  const range = state.selection.main
  const active = enclosing(state, range, image ? 'Image' : 'Link')
  if (active) {
    const [open, close] = active.getChildren('LinkMark')
    if (open && close) {
      return edit(state, [
        { from: active.from, to: open.to },
        { from: close.from, to: active.to },
      ])
    }
  }

  // Link labels can't span paragraph boundaries. Leave other lines untouched.
  const line = state.doc.lineAt(range.from)
  const to = Math.min(range.to, line.to)
  const from = Math.min(to, Math.max(range.from, contentStart(line)))
  const text = state.sliceDoc(from, to)
  const isUrl = /^(?:https?:\/\/|mailto:)\S+$/i.test(text)
  const url = isUrl ? text.replaceAll('(', '%28').replaceAll(')', '%29') : 'https://'
  const label = text && !isUrl ? text.replace(/[[\]]/g, '\\$&') : image ? 'popis obrázku' : 'odkaz'
  const start = image ? '![' : '['
  const insert = `${start}${label}](${url})`
  const editLabel = !text || isUrl
  const anchor = from + start.length + (editLabel ? 0 : label.length + 2)
  return {
    changes: { from, to, insert },
    selection: { anchor, head: anchor + (editLabel ? label : url).length },
  }
}

function fence(state: EditorState) {
  const active = enclosing(state, state.selection.main, 'FencedCode')
  if (active) {
    const [open, close] = active.getChildren('CodeMark')
    if (open && close) {
      const line = state.doc.lineAt(open.from)
      const start = line.to + 1
      const end = state.doc.lineAt(close.from).from - 1
      if (start > end) return edit(state, { from: active.from, to: active.to })
      const prefix = state.sliceDoc(line.from, active.from)
      const from = state.doc.lineAt(start).text.startsWith(prefix) ? line.from : active.from
      return edit(state, [
        { from, to: start },
        { from: end, to: active.to },
      ])
    }
  }
  const lines = selectedLines(state)
  const from = lines[0].from
  const to = lines[lines.length - 1].to
  const marker = backticks(state.sliceDoc(from, to), 3)
  if (from === to) {
    return {
      changes: { from, insert: marker + '\n\n' + marker },
      selection: { anchor: from + marker.length + 1 },
    }
  }
  return edit(state, [
    { from, insert: marker + '\n' },
    { from: to, insert: '\n' + marker },
  ])
}

function insertBlock(state: EditorState, action: 'table' | 'rule') {
  // A separator must have a blank line before it or it becomes a setext heading.
  const at = state.selection.main.to
  const before = state.sliceDoc(Math.max(0, at - 2), at)
  const after = state.sliceDoc(at, at + 2)
  const left = !before || before === '\n\n' ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const right = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
  const block = action === 'table' ? '| Název | Hodnota |\n| --- | --- |\n| Položka | 1 |' : '---'
  const anchor = at + left.length + 2
  const selection =
    action === 'table'
      ? { anchor, head: anchor + 'Název'.length }
      : { anchor: at + left.length + block.length + 2 }
  return { changes: { from: at, insert: left + block + right }, selection }
}

function command(state: EditorState, action: FormatAction): TransactionSpec {
  switch (action) {
    case 'bold':
    case 'italic':
    case 'strike':
    case 'code':
      return inline(state, action)
    case 'image':
    case 'link':
      return link(state, action === 'image')
    case 'fence':
      return fence(state)
    case 'rule':
    case 'table':
      return insertBlock(state, action)
    default:
      return changeLines(state, action)
  }
}

export function format(view: EditorView, action: FormatAction): boolean {
  if (view.state.readOnly) return false
  view.focus()
  view.dispatch({
    ...command(view.state, action),
    annotations: isolateHistory.of('full'),
    userEvent: 'input.format',
    scrollIntoView: true,
  })
  return true
}
