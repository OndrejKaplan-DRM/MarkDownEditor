// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { insertImage } from '../src/editor/insertImage'

const pixel =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const png = new File([Uint8Array.from(atob(pixel), (c) => c.charCodeAt(0))], 'Hory.png', {
  type: 'image/png',
})
const markdown = `![Hory](data:image/png;base64,${pixel})`
let view: EditorView

beforeEach(() => {
  view = new EditorView({
    parent: document.body,
    extensions: history(),
    doc: 'A B',
    selection: { anchor: 2 },
  })
})

afterEach(() => {
  view.destroy()
  vi.unstubAllGlobals()
})

it('inserts a portable offline image in one undo step', async () => {
  await insertImage(view, png)
  expect(view.state.doc.toString()).toBe('A ' + markdown + 'B')
  expect(view.state.selection.main.head).toBe(2 + markdown.length)
  expect(undo(view)).toBe(true)
  expect(view.state.doc.toString()).toBe('A B')
})

it('keeps the original insertion point without moving a newer selection', async () => {
  const reading = insertImage(view, png)
  view.dispatch({ selection: { anchor: 0 } })
  await reading
  expect(view.state.doc.toString()).toBe('A ' + markdown + 'B')
  expect(view.state.selection.main.head).toBe(0)
})

it('does not insert at stale offsets after changes, a document switch or unmount', async () => {
  const changed = insertImage(view, png)
  view.dispatch({ changes: { from: 0, insert: 'X' } })
  await expect(changed).rejects.toThrow('změnil')
  expect(view.state.doc.toString()).toBe('XA B')
  const switched = insertImage(view, png)
  view.setState(EditorState.create({ doc: 'Jiný dokument' }))
  await expect(switched).rejects.toThrow('změnil')
  expect(view.state.doc.toString()).toBe('Jiný dokument')
  const unmounted = insertImage(view, png)
  view.destroy()
  await expect(unmounted).rejects.toThrow('změnil')
})

it('blocks injected Markdown in filenames', async () => {
  await insertImage(view, new File([png], 'foto](odkaz)\n![xx.png', { type: png.type }))
  expect(view.state.doc.toString()).toBe('A ' + markdown.replace('Hory', 'foto (odkaz) xx') + 'B')
})

it('rejects SVG, fake types, malformed images and oversized files', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
  for (const type of ['image/svg+xml', 'image/png', 'image/jpeg', 'text/html']) {
    await expect(insertImage(view, new File([svg], 'x.png', { type }))).rejects.toThrow('platný')
  }
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error()))
  await expect(insertImage(view, png)).rejects.toThrow('platný')
  const huge = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'big.png', { type: png.type })
  await expect(insertImage(view, huge)).rejects.toThrow('4 MiB')
  expect(view.state.doc.toString()).toBe('A B')
})
