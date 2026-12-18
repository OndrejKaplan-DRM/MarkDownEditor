const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

const extensions = ['md', 'markdown', 'mdown', 'mkd', 'txt']
const limit = 16 * 1024 * 1024
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const supported = (name) => extensions.includes(path.extname(name).slice(1).toLowerCase())

class ConflictError extends Error {}
class DocumentError extends Error {}

function suggestName(name) {
  // The renderer may suggest a filename, never a path for the native dialog.
  const base = path.win32
    .basename(name)
    .replace(/[<>:"|?*\p{Cc}]/gu, '')
    .trim()
  const file = base && !/^\.+$/.test(base) ? base : 'Bez názvu'
  return supported(file) ? file : file + '.md'
}

function checkSize(size) {
  if (size > limit) throw new DocumentError('Soubor je větší než 16 MiB.')
}

async function snapshot(filename) {
  if (!supported(filename)) throw new DocumentError('Vyberte soubor Markdown nebo prostý text.')
  const target = await fs.realpath(filename)
  if (!supported(target)) throw new DocumentError('Odkaz nevede na textový soubor.')
  const info = await fs.stat(target)
  if (!info.isFile()) throw new DocumentError('Vyberte běžný soubor.')
  checkSize(info.size)
  const data = await fs.readFile(target)
  checkSize(data.length)
  let content
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    throw new DocumentError('Soubor není v kódování UTF-8.')
  }
  if (content.includes('\0')) throw new DocumentError('Soubor obsahuje binární data.')
  const bom = data.subarray(0, 3).equals(Buffer.from('\uFEFF'))
  const eol = content.match(/\r\n?|\n/)?.[0] ?? '\n'
  const record = { target, hash: digest(data), mode: info.mode & 0o777, bom, eol }
  return { content: content.replace(/\r\n?/g, '\n'), record }
}

async function replace(record, bytes) {
  const { target, hash, mode } = record
  const temporary = path.join(path.dirname(target), '.folio-' + randomUUID() + '.tmp')
  const file = await fs.open(temporary, 'wx', 0o600)
  try {
    try {
      await file.writeFile(bytes)
      if (mode !== undefined) await file.chmod(mode)
      await file.sync()
    } finally {
      await file.close()
    }

    if (hash) {
      // Re-read just before rename, including when a native Save As dialog
      // confirmed an overwrite. Never restore an externally removed file silently.
      const current = await snapshot(target).catch(() => null)
      if (
        current?.record.hash !== hash ||
        current.record.target !== target ||
        (process.platform !== 'win32' && current.record.mode !== mode)
      ) {
        throw new ConflictError()
      }
      await fs.access(target, fs.constants.W_OK)
      await fs.rename(temporary, target)
    } else {
      // Atomically publish without clobbering a file created after the dialog.
      try {
        await fs.link(temporary, target)
      } catch (error) {
        if (error.code === 'EEXIST') throw new ConflictError()
        if (!['EPERM', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP'].includes(error.code)) throw error
        // FAT volumes do not support hard links. Only copy to a new file.
        await fs.copyFile(temporary, target, fs.constants.COPYFILE_EXCL)
      }
    }
  } finally {
    await fs.unlink(temporary).catch(() => {})
  }
}

// Only paths returned by the OS or a native picker may enter this store.
// The renderer receives random session handles, not filesystem capabilities
// for arbitrary paths. Keeping independent hashes protects duplicate opens.
class Documents {
  #records = new Map()

  async open(filename) {
    const { content, record } = await snapshot(filename)
    const token = randomUUID()
    this.#records.set(token, record)
    return { name: path.basename(record.target), token, content }
  }

  async saveAs(filename, content, { overwrite = true } = {}) {
    let record
    try {
      record = (await snapshot(filename)).record
      if (!overwrite) throw new ConflictError()
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      record = { target: filename, bom: false, eol: '\n' }
    }
    return this.#write(randomUUID(), record, content)
  }

  async save(token, content) {
    const record = this.#records.get(token)
    return record ? this.#write(token, record, content) : null
  }

  async #write(token, record, content) {
    if (typeof content !== 'string' || content.includes('\0')) {
      throw new DocumentError('Dokument musí obsahovat prostý text.')
    }
    checkSize(Buffer.byteLength(content))
    const bytes = Buffer.from(
      (record.bom ? '\uFEFF' : '') + content.replace(/\r\n?|\n/g, record.eol),
    )
    checkSize(bytes.length)
    await replace(record, bytes)
    this.#records.set(token, { ...record, hash: digest(bytes), mode: record.mode ?? 0o600 })
    return { name: path.basename(record.target), token }
  }
}

module.exports = { Documents, DocumentError, ConflictError, extensions, supported, suggestName }
