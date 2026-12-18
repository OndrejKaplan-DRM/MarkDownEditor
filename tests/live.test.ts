// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { GFM } from '@lezer/markdown'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { liveFocus, liveMarkdown } from '../src/editor/live'

let view: EditorView
const mode = new Compartment()

function start(doc: string, readOnly = false) {
  view = new EditorView({
    parent: document.body,
    doc,
    extensions: [
      history(),
      markdown({ extensions: [GFM] }),
      liveFocus,
      mode.of(liveMarkdown({ focus: true })),
      EditorState.readOnly.of(readOnly),
    ],
  })
  return view.contentDOM
}

afterEach(() => {
  view?.destroy()
  vi.restoreAllMocks()
})

describe('live Markdown', () => {
  it('shows only markup at a focused caret and preserves raw text across modes', async () => {
    const source = '# Titul\n\nText **tučně** *kurzívou* ~~pryč~~'
    const dom = start(source)
    expect(dom.querySelector('.md-h1')?.textContent).toBe('Titul')
    expect(dom.querySelector('.md-em')?.textContent).toBe('kurzívou')
    expect(dom.querySelector('.md-strike')?.textContent).toBe('pryč')
    view.focus()
    view.dispatch({ selection: { anchor: source.indexOf('tučně') + 1 } })
    await Promise.resolve()
    expect(dom.querySelector('.md-current')?.textContent).toBe('Text **tučně** kurzívou pryč')
    view.dispatch({ effects: mode.reconfigure([]) })
    expect(dom.textContent).toContain('# Titul')
    expect(dom.querySelector('.md-strong')).toBeNull()
    view.dispatch({
      effects: mode.reconfigure(liveMarkdown({ focus: false })),
      selection: { anchor: 1 },
    })
    expect(dom.querySelector('.md-h1')?.textContent).toBe('# Titul')
    expect(dom.querySelector('.md-strong')?.textContent).toBe('tučně')
    expect(view.state.doc.toString()).toBe(source)
  })

  it('keeps fenced syntax literal and styles multiline blocks, lists and inline code', () => {
    const dom = start('Ahoj\n===\n\n> _ano_\n> text\n\n- `ukázka`\n\n---\n\n```js\n# **txt**\n```')
    expect(dom.querySelector('.md-h1')?.textContent).toBe('Ahoj')
    expect(dom.querySelectorAll('.md-quote')).toHaveLength(2)
    expect(dom.querySelector('.md-bullet')?.textContent).toBe('•')
    expect(dom.querySelector('.md-code')?.textContent).toBe('ukázka')
    expect(dom.querySelector('.md-rule')).not.toBeNull()
    expect(dom.querySelector('.md-code-block:not(.md-folded)')?.textContent).toBe('# **txt**')
  })

  it('checks one task after its position changes, with undo support', () => {
    const source = '- [ ] první\n- [x] druhý'
    const dom = start(source)
    view.dispatch({ changes: { from: 0, insert: 'Nový\n\n' } })
    dom.querySelector('input')!.click()
    expect(view.state.doc.toString()).toBe('Nový\n\n- [x] první\n- [x] druhý')
    expect(dom.querySelectorAll('.md-done')).toHaveLength(2)
    expect(undo(view)).toBe(true)
    expect(view.state.doc.toString()).toBe('Nový\n\n' + source)
  })

  it('disables task widgets in read-only documents', () => {
    const dom = start('- [ ] úkol', true)
    expect(dom.querySelector('input')?.disabled).toBe(true)
  })

  it('loads bundled artwork, keeps unknown images as text, and allows source editing', async () => {
    const source =
      '![Sever](folio:sever)\n\n![zvenku](https://example.test/a.jpg)\n\n![X](javascript:alert(1))'
    const dom = start(source)
    expect(dom.querySelectorAll('img[src]')).toHaveLength(1)
    const image = dom.querySelector<HTMLImageElement>('.md-image')!
    expect(image.alt).toBe('Sever')
    expect(image.classList.contains('md-panorama')).toBe(true)
    expect(dom.textContent).toContain('![zvenku]')
    image.click()
    await Promise.resolve()
    expect(view.state.selection.main.head).toBe(2)
    expect(dom.textContent).toContain('![Sever](folio:sever)')
    expect(view.state.doc.toString()).toBe(source)
  })

  it('renders aligned GFM tables including empty cells, escaped pipes and literal HTML', async () => {
    const source =
      'Začátek\n\n| A | B | C |\n| :- | -: | :-: |\n| a\\|b |  | <img src=x> |\n\nKonec'
    const dom = start(source)
    const cells = [...dom.querySelectorAll('td')]
    expect(cells.map((cell) => cell.textContent)).toEqual(['a|b', '', '<img src=x>'])
    expect(cells.map((cell) => cell.style.textAlign)).toEqual(['left', 'right', 'center'])
    expect(dom.querySelector('img')).toBeNull()
    cells[2].click()
    await Promise.resolve()
    expect(view.state.selection.main.head).toBe(source.indexOf('<img'))
    expect(dom.querySelector('table')).toBeNull()
    expect(view.state.doc.toString()).toBe(source)
  })

  it('only opens safe links on explicit Ctrl+click', () => {
    const dom = start('[A](https://example.test) [B](javascript:alert(1))')
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const links = dom.querySelectorAll<HTMLElement>('.md-link')
    expect(links).toHaveLength(2)
    expect(links[1].dataset.mdUrl).toBeUndefined()
    links[0].dispatchEvent(new MouseEvent('mousedown', { ctrlKey: true, bubbles: true }))
    expect(open).toHaveBeenCalledWith('https://example.test/', '_blank', 'noopener,noreferrer')
  })
})
