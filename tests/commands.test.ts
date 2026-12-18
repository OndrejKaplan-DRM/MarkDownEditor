// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { GFM } from '@lezer/markdown'
import { afterEach, describe, expect, it } from 'vitest'
import { format, type FormatAction } from '../src/editor/commands'

let view: EditorView

function start(doc: string, anchor = 0, head = doc.length, readOnly = false) {
  view = new EditorView({
    parent: document.body,
    doc,
    selection: { anchor, head },
    extensions: [history(), markdown({ extensions: [GFM] }), EditorState.readOnly.of(readOnly)],
  })
}

afterEach(() => view.destroy())

function apply(action: FormatAction) {
  expect(format(view, action)).toBe(true)
  return view.state.doc.toString()
}

function selected() {
  const { from, to } = view.state.selection.main
  return view.state.sliceDoc(from, to)
}

describe('inline formatting', () => {
  it.each([
    ['bold', '**Příliš**'],
    ['italic', '*Příliš*'],
    ['strike', '~~Příliš~~'],
    ['code', '`Příliš`'],
  ] as const)('toggles %s without dropping a backwards selection', (action, wrapped) => {
    start('Příliš žluťoučký', 6, 0)
    expect(apply(action)).toBe(wrapped + ' žluťoučký')
    expect(selected()).toBe('Příliš')
    expect(view.state.selection.main.head).toBeLessThan(view.state.selection.main.anchor)
    expect(apply(action)).toBe('Příliš žluťoučký')
    expect(selected()).toBe('Příliš')
  })

  it('distinguishes overlapping emphasis at a caret', () => {
    start('***pero***', 5, 5)
    expect(apply('bold')).toBe('*pero*')
    expect(apply('italic')).toBe('pero')
    expect(view.state.selection.main.head).toBe(2)
  })

  it('accepts a whole span including delimiters', () => {
    start('__tučně__')
    expect(apply('bold')).toBe('tučně')
    expect(selected()).toBe('tučně')
  })

  it('toggles bold inside a fully selected italic span across lines', () => {
    start('*A*\n*B*')
    expect(apply('bold')).toBe('***A***\n***B***')
    expect(apply('bold')).toBe('*A*\n*B*')
  })

  it('keeps task markers inside quoted lists intact', () => {
    start('> - [x] Ano')
    expect(apply('italic')).toBe('> - [x] *Ano*')
  })

  it('selects the inline placeholder for typing and isolates undo steps', () => {
    start('A ', 2, 2)
    expect(apply('bold')).toBe('A **tučně**')
    expect(selected()).toBe('tučně')
    view.dispatch(view.state.replaceSelection('B'))
    expect(view.state.doc.toString()).toBe('A **B**')
    expect(undo(view)).toBe(true)
    expect(view.state.doc.toString()).toBe('A **tučně**')
    expect(undo(view)).toBe(true)
    expect(view.state.doc.toString()).toBe('A ')
  })

  it('preserves line structure, trailing whitespace and checked tasks', () => {
    const source = '# Titul\n\n- [x] text  \n- [ ] další'
    start(source)
    expect(apply('bold')).toBe('# **Titul**\n\n- [x] **text**  \n- [ ] **další**')
    expect(apply('bold')).toBe(source)
  })

  it('protects backticks with longer delimiters and reversible padding', () => {
    start('a`b`')
    expect(apply('code')).toBe('`` a`b` ``')
    expect(selected()).toBe('a`b`')
    expect(apply('code')).toBe('a`b`')
  })

  it('selects the link destination then removes the link without dropping the label', () => {
    start('číst')
    expect(apply('link')).toBe('[číst](https://)')
    expect(selected()).toBe('https://')
    expect(apply('link')).toBe('číst')
  })

  it('uses a selected URL for the image and selects its description', () => {
    start('https://example.test/a(1).png')
    expect(apply('image')).toBe('![popis obrázku](https://example.test/a%281%29.png)')
    expect(selected()).toBe('popis obrázku')
  })

  it('keeps link labels inside a single block', () => {
    start('## Nadpis\n\nText')
    expect(apply('link')).toBe('## [Nadpis](https://)\n\nText')
  })
})

describe('block commands', () => {
  it('changes list styles and skips ending lines and paragraph breaks', () => {
    start('a\nb\n\nc\nd', 0, 7)
    expect(apply('ordered')).toBe('1. a\n2. b\n\n3. c\nd')
    expect(apply('task')).toBe('- [ ] a\n- [ ] b\n\n- [ ] c\nd')
    expect(apply('task')).toBe('a\nb\n\nc\nd')
  })

  it('preserves nested list indentation and completed items when adding tasks', () => {
    start('- [x] A\n  - B')
    expect(apply('task')).toBe('- [x] A\n  - [ ] B')
    expect(apply('bullet')).toBe('- A\n  - B')
  })

  it('changes only the current heading and maintains caret position', () => {
    start('# První\nDalší', 3, 3)
    expect(apply('h3')).toBe('### První\nDalší')
    expect(view.state.selection.main.head).toBe(5)
    expect(apply('quote')).toBe('> První\nDalší')
    expect(apply('paragraph')).toBe('První\nDalší')
    expect(view.state.selection.main.head).toBe(1)
  })

  it('positions the cursor after the marker on an empty line', () => {
    start('')
    expect(apply('h2')).toBe('## ')
    expect(view.state.selection.main.head).toBe(3)
    expect(apply('h2')).toBe('')
  })

  it('creates a separate rule and leaves a new paragraph', () => {
    start('Úvod', 4, 4)
    expect(apply('rule')).toBe('Úvod\n\n---\n\n')
    expect(view.state.selection.main.head).toBe(view.state.doc.length)
  })

  it('inserts a GFM table between paragraphs without overwriting the selection', () => {
    start('Před\n\nPo', 0, 4)
    expect(apply('table')).toMatch(/^Před\n\n\| Název [^]+\|\n\nPo$/)
    expect(selected()).toBe('Název')
  })

  it('fences whole lines around literal delimiters and reverses the operation', () => {
    const text = 'příklad\n```\ntext\n```'
    start(text)
    expect(apply('fence')).toBe('````\n' + text + '\n````')
    expect(selected()).toBe(text)
    expect(apply('fence')).toBe(text)
  })

  it('positions the caret inside a new code block', () => {
    start('')
    expect(apply('fence')).toBe('```\n\n```')
    expect(view.state.selection.main.head).toBe(4)
    expect(apply('fence')).toBe('')
  })

  it('retains the original quote depth when removing a code fence', () => {
    start('> ```\n> x\n> ```', 7, 7)
    expect(apply('fence')).toBe('> x')
  })

  it('does not alter a read-only document', () => {
    start('text', 0, 4, true)
    expect(format(view, 'bold')).toBe(false)
    expect(view.state.doc.toString()).toBe('text')
  })
})
