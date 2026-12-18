import { WidgetType, type EditorView } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'

/** Resolve positions from the current view, since typing above a widget may move it. */
function editAt(view: EditorView, element: HTMLElement, offset: number) {
  const anchor = view.posAtDOM(element) + offset
  view.focus()
  view.dispatch({ selection: { anchor }, scrollIntoView: true, userEvent: 'select.pointer' })
}

export class TaskBox extends WidgetType {
  constructor(readonly checked: boolean) {
    super()
  }

  override eq(other: TaskBox) {
    return this.checked === other.checked
  }

  toDOM(view: EditorView) {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.className = 'md-checkbox'
    box.checked = this.checked
    box.disabled = view.state.readOnly
    box.setAttribute('aria-label', this.checked ? 'Označit úkol jako nesplněný' : 'Splnit úkol')
    box.onmousedown = (e) => e.preventDefault()
    box.onchange = () => {
      const from = view.posAtDOM(box) + 1
      if (view.state.readOnly || !/^\[[ xX]\]$/.test(view.state.sliceDoc(from - 1, from + 2))) {
        box.checked = this.checked
        return
      }
      view.dispatch({
        changes: { from, to: from + 1, insert: box.checked ? 'x' : ' ' },
        userEvent: 'input.task',
      })
    }
    return box
  }
}

export class Picture extends WidgetType {
  constructor(
    readonly source: string,
    readonly alt: string,
    readonly panoramic: boolean,
  ) {
    super()
  }

  override eq(other: Picture) {
    return (
      this.source === other.source && this.alt === other.alt && this.panoramic === other.panoramic
    )
  }

  toDOM(view: EditorView) {
    const image = document.createElement('img')
    image.alt = this.alt
    image.title = 'Upravit obrázek'
    image.draggable = false
    image.className = this.panoramic ? 'md-image md-panorama' : 'md-image'
    image.onload = image.onerror = () => view.requestMeasure()
    image.onmousedown = (e) => e.preventDefault()
    image.onclick = () => editAt(view, image, 2)
    image.src = this.source
    return image
  }
}

export class Bullet extends WidgetType {
  override eq() {
    return true
  }

  override ignoreEvent() {
    return false
  }

  toDOM() {
    const dot = document.createElement('span')
    dot.className = 'md-bullet'
    dot.textContent = '•'
    return dot
  }
}

type Alignment = 'left' | 'center' | 'right'

/** Use parsed separators so escaped pipes and empty cells keep their columns. */
export function tableRows(node: SyntaxNode, source: string) {
  const separator = node.getChild('TableDelimiter')!
  const align: Alignment[] = source
    .slice(separator.from - node.from, separator.to - node.from)
    .split('|')
    .map((cell) => cell.trim())
    .filter(Boolean)
    .map((cell) => {
      if (!cell.endsWith(':')) return 'left'
      return cell.startsWith(':') ? 'center' : 'right'
    })
  const rows = [node.getChild('TableHeader')!, ...node.getChildren('TableRow')].map((row) => {
    const begin = row.from - node.from
    const end = row.to - node.from
    const pipes = row.getChildren('TableDelimiter').map((pipe) => pipe.from - node.from)
    if (!pipes.length || source.slice(begin, pipes[0]).trim()) pipes.unshift(begin - 1)
    if (source.slice(pipes[pipes.length - 1] + 1, end).trim()) pipes.push(end)
    return pipes.slice(1).map((right, i) => {
      const left = pipes[i] + 1
      const value = source.slice(left, right)
      return {
        text: value.trim().replace(/\\\|/g, '|'),
        offset: left + value.length - value.trimStart().length,
      }
    })
  })
  return { align, rows }
}

export class MarkdownTable extends WidgetType {
  constructor(
    readonly node: SyntaxNode,
    readonly source: string,
  ) {
    super()
  }

  override eq(other: MarkdownTable) {
    return this.source === other.source
  }

  toDOM(view: EditorView) {
    const { rows, align } = tableRows(this.node, this.source)
    const container = document.createElement('div')
    container.className = 'md-table-wrap'
    container.title = 'Upravit tabulku'
    const table = document.createElement('table')
    table.className = 'md-table'
    container.append(table)
    const header = table.createTHead()
    const body = table.createTBody()
    rows.forEach((cells, index) => {
      const row = (index === 0 ? header : body).insertRow()
      cells.forEach(({ text, offset }, column) => {
        const cell = document.createElement(index === 0 ? 'th' : 'td')
        cell.textContent = text
        cell.style.textAlign = align[column] ?? 'left'
        cell.onmousedown = (event) => event.preventDefault()
        cell.onclick = () => editAt(view, container, Math.max(offset, 1))
        row.append(cell)
      })
    })
    return container
  }
}
