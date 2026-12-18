const assert = require('node:assert/strict')
const { mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { join, resolve } = require('node:path')
const { test } = require('node:test')
const { _electron: electron } = require('playwright')

test('desktop opens a Markdown argument, isolates the editor and saves through IPC', async (t) => {
  const root = resolve(__dirname, '..')
  const work = join(root, 'work')
  await mkdir(work, { recursive: true })
  const temp = await mkdtemp(join(work, 'desktop-smoke-'))
  let app
  t.after(async () => {
    await app?.close()
    await rm(temp, { recursive: true, force: true, maxRetries: 3 })
  })

  const file = join(temp, 'Zkouška souboru.md')
  const content = '# Zkouška z příkazové řádky'
  await writeFile(file, content)
  const headless =
    process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY
  app = await electron.launch({
    cwd: root,
    args: [
      ...(headless ? ['--headless', '--ozone-platform=headless', '--disable-gpu'] : []),
      '--user-data-dir=' + join(temp, 'profile'),
      '.',
      file,
    ],
    timeout: 20_000,
  })
  const page = await app.firstWindow({ timeout: 15_000 })
  await page.locator('.cm-content').getByText(content.slice(2)).first().waitFor({ timeout: 15_000 })
  assert.equal(page.url(), 'folio://app/index.html')
  assert.equal(await page.evaluate(() => typeof globalThis.require), 'undefined')

  const prefs = await app.evaluate(({ BrowserWindow, dialog }, path) => {
    // Stub only OS dialogs. The renderer must use the real preload and IPC.
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    dialog.showSaveDialog = async () => ({ canceled: true })
    dialog.showMessageBox = async () => ({ response: 1 })
    const { sandbox, nodeIntegration, contextIsolation } =
      BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()
    return { sandbox, nodeIntegration, contextIsolation }
  }, file)
  assert.deepEqual(prefs, { sandbox: true, nodeIntegration: false, contextIsolation: true })

  const typed = content + '\n\nNapsáno v editoru.'
  await page.locator('.cm-content').focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(typed)
  await page.keyboard.press('ControlOrMeta+s')
  await page.getByText('Uloženo na disk jako Zkouška souboru.md').waitFor({ timeout: 5000 })
  assert.equal(await readFile(file, 'utf8'), typed)

  // Exercise the real blob downloads, supplying a test destination only after
  // the app's normal save-dialog and origin checks have run.
  for (const [label, name] of [
    ['Exportovat HTML', 'Zkouška souboru.html'],
    ['Zálohovat knihovnu', 'Folio.zip'],
  ]) {
    const destination = join(temp, name)
    await app.evaluate(({ session }, target) => {
      globalThis.exportResult = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 8000)
        session.defaultSession.once('will-download', (event, item) => {
          if (event.defaultPrevented) return resolve(null)
          const { title, defaultPath } = item.getSaveDialogOptions()
          item.setSavePath(target)
          item.once('done', (_event, state) => {
            clearTimeout(timer)
            resolve({ title, defaultPath, state })
          })
        })
      })
    }, destination)
    await page.getByRole('button', { name: 'Další možnosti' }).click()
    await page.getByText(label, { exact: true }).click()
    const result = await app.evaluate(() => globalThis.exportResult)
    assert.deepEqual(result, { title: label, defaultPath: name, state: 'completed' })
    const exported = await readFile(destination)
    if (name.endsWith('.html')) assert.match(exported.toString(), /Napsáno v editoru\./)
    else assert.equal(exported.toString('ascii', 0, 2), 'PK')
  }

  const opened = await page.evaluate(() => globalThis.folioDesktop.open())
  assert.equal(opened.name, 'Zkouška souboru.md')
  assert.equal(opened.content, typed)
  assert.ok(opened.token)
  const edited = { ...opened, content: content + '\n\nUloženo.' }
  const saved = await page.evaluate((doc) => globalThis.folioDesktop.save(doc), edited)
  assert.equal(saved.name, opened.name)
  assert.equal(await readFile(file, 'utf8'), edited.content)

  const external = content + '\n\nExterní změna.'
  await writeFile(file, external)
  const conflict = await page.evaluate((doc) => globalThis.folioDesktop.save(doc), edited)
  assert.equal(conflict, null)
  assert.equal(await readFile(file, 'utf8'), external)

  assert.equal(await page.evaluate(() => globalThis.open('about:blank') === null), true)
  const blocked = await app.evaluate(({ BrowserWindow }) => {
    const web = BrowserWindow.getAllWindows()[0].webContents
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 5000)
      web.once('will-navigate', (event) => {
        clearTimeout(timer)
        resolve(event.defaultPrevented)
      })
      web.executeJavaScript('location.href = "folio://app/blocked.html"')
    })
  })
  assert.equal(blocked, true)
  assert.equal(page.url(), 'folio://app/index.html')
})
