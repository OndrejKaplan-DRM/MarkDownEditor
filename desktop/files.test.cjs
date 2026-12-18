const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { ConflictError, DocumentError, Documents, suggestName } = require('./files.cjs')

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'folio-test-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return { dir, filename: path.join(dir, 'Žluťoučký kůň.md'), documents: new Documents() }
}

test('normalizes text for CodeMirror but preserves BOM and CRLF on disk', async (t) => {
  const { dir, filename, documents } = await fixture(t)
  await fs.writeFile(filename, '\uFEFF# Město\r\n\r\nKvěten', { mode: 0o640 })
  const { content, token, name } = await documents.open(filename)
  assert.equal(content, '# Město\n\nKvěten')
  assert.equal(name.normalize(), 'Žluťoučký kůň.md')
  const originalMode = (await fs.stat(filename)).mode
  assert.deepEqual(await documents.save(token, content + '\n'), { name, token })
  assert.equal(await fs.readFile(filename, 'utf8'), '\uFEFF# Město\r\n\r\nKvěten\r\n')
  assert.equal((await fs.stat(filename)).mode, originalMode)
  assert.deepEqual(await fs.readdir(dir), [name])
})

test('only issued handles work and Save As creates an independent document', async (t) => {
  const { dir, filename, documents } = await fixture(t)
  const { token } = await documents.saveAs(filename, '# Kapitola první')
  assert.equal(await documents.save(filename, 'invalid'), null)
  assert.equal(await new Documents().save(token, 'invalid'), null)
  const copy = path.join(dir, 'copy.markdown')
  const second = await documents.saveAs(copy, 'copy')
  await documents.save(second.token, 'revised copy')
  await documents.save(token, 'original')
  assert.equal(await fs.readFile(filename, 'utf8'), 'original')
  assert.equal(await fs.readFile(copy, 'utf8'), 'revised copy')
})

test('external edits, deletion and stale handles never silently overwrite files', async (t) => {
  const { dir, filename, documents } = await fixture(t)
  const { token } = await documents.saveAs(filename, 'original')
  const duplicate = await documents.open(filename)
  await documents.save(token, 'modified')
  await assert.rejects(documents.save(duplicate.token, 'old'), ConflictError)
  await fs.writeFile(filename, 'external')
  await assert.rejects(documents.save(token, 'local'), ConflictError)
  await assert.rejects(documents.saveAs(filename, 'local', { overwrite: false }), ConflictError)
  assert.equal(await fs.readFile(filename, 'utf8'), 'external')
  await fs.unlink(filename)
  await assert.rejects(documents.save(token, 'local'), ConflictError)
  assert.deepEqual(await fs.readdir(dir), [])
})

test('rejects binary, non-UTF-8, unsupported or oversized documents', async (t) => {
  const { dir, filename, documents } = await fixture(t)
  await assert.rejects(documents.saveAs(path.join(dir, 'editor.cjs'), 'code'), DocumentError)
  for (const data of ['a\0b', Buffer.from([0xc3, 0x28])]) {
    await fs.writeFile(filename, data)
    await assert.rejects(documents.open(filename), DocumentError)
    await assert.rejects(documents.saveAs(filename, 'text'), DocumentError)
  }
  await fs.truncate(filename, 16 * 1024 * 1024 + 1)
  await assert.rejects(documents.open(filename), DocumentError)
})

test('dialog suggestions sanitize incoming names on all operating systems', () => {
  assert.equal(suggestName('../../Zkouška'), 'Zkouška.md')
  assert.equal(suggestName('C:\\bad\\notes.MD'), 'notes.MD')
  assert.equal(suggestName('..'), 'Bez názvu.md')
  assert.equal(suggestName('app.js'), 'app.js.md')
})
