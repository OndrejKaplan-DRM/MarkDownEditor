const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } = require('electron')
const { createHash } = require('node:crypto')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { fileURLToPath } = require('node:url')
const {
  Documents,
  DocumentError,
  ConflictError,
  extensions,
  supported,
  suggestName,
} = require('./files.cjs')

const origin = 'folio://app'
const entry = origin + '/index.html'
const documents = new Documents()
const filters = [{ name: 'Markdown a prostý text', extensions }]
const pending = []
let win
let listening = false
let ready = false
let opening = false
let busy = false

// Serve exactly one self-contained resource. The renderer never needs file://
// access or the ability to load code from user documents or a remote server.
protocol.registerSchemesAsPrivileged([
  { scheme: 'folio', privileges: { standard: true, secure: true } },
])

async function serveEditor() {
  const html = await readFile(path.join(__dirname, '../dist/index.html'), 'utf8')
  const hashes = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi), ([, code]) => {
    const hash = createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')
    return "'sha256-" + hash + "'"
  })
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "style-src 'unsafe-inline'",
    'font-src data:',
    'img-src data: blob:',
    "frame-src 'self' blob: data:",
    'script-src ' + hashes.join(' '),
  ].join('; ')
  protocol.handle('folio', ({ url }) =>
    url === entry
      ? new Response(html, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': policy,
          },
        })
      : new Response(null, { status: 404 }),
  )
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  )
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.on('will-download', saveExport)
}

function saveExport(event, item, contents, frame) {
  // Only an explicit export from the editor may reach the native save dialog.
  // A URL by itself does not authenticate the document that initiated it.
  const name = path.win32.basename(item.getFilename())
  const ext = path.extname(name).toLowerCase()
  const html = ext === '.html' && item.getMimeType() === 'text/html'
  const zip = ext === '.zip' && item.getMimeType() === 'application/zip'
  if (
    !win ||
    contents !== win.webContents ||
    frame !== contents.mainFrame ||
    frame.url !== entry ||
    item.getInitiatorOrigin() !== origin ||
    !item.getURL().startsWith('blob:' + origin + '/') ||
    !item.hasUserGesture() ||
    !(html || zip)
  ) {
    event.preventDefault()
    return
  }
  item.setSaveDialogOptions({
    title: html ? 'Exportovat HTML' : 'Zálohovat knihovnu',
    defaultPath: name,
    filters: [{ name: html ? 'Dokument HTML' : 'Archiv ZIP', extensions: [ext.slice(1)] }],
    properties: ['showOverwriteConfirmation', 'createDirectory'],
  })
  item.once('done', (_event, state) => {
    if (state === 'interrupted' && win) void showError('Export se nepodařilo uložit.')
  })
}

function trusted(event) {
  return (
    win &&
    event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame &&
    event.senderFrame?.url === entry
  )
}

function showError(message, error) {
  const detail =
    error instanceof DocumentError
      ? error.message
      : 'Zkontrolujte umístění souboru, přístupová práva a volné místo na disku.'
  return dialog.showMessageBox(win, { type: 'error', message, detail, buttons: ['Zavřít'] })
}

async function openFile(filename) {
  try {
    return await documents.open(filename)
  } catch (error) {
    await showError('Soubor se nepodařilo otevřít.', error)
    return null
  }
}

async function saveFile({ token, name, content }) {
  try {
    if (token) {
      const saved = await documents.save(token, content)
      if (saved) return saved
    }
    const choice = await dialog.showSaveDialog(win, {
      title: 'Uložit jako',
      filters,
      defaultPath: suggestName(name),
      properties: ['showOverwriteConfirmation', 'createDirectory'],
    })
    if (choice.canceled) return null
    const filename = path.extname(choice.filePath) ? choice.filePath : choice.filePath + '.md'
    // The native overwrite confirmation applies only to the exact path shown.
    return await documents.saveAs(filename, content, { overwrite: filename === choice.filePath })
  } catch (error) {
    if (error instanceof ConflictError) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        message: 'Soubor se od otevření změnil nebo již není dostupný.',
        detail: 'Aby se zachovaly obě verze, můžete dokument uložit jako nový soubor.',
        buttons: ['Uložit jako…', 'Zrušit'],
        cancelId: 1,
      })
      return response === 0 ? saveFile({ name, content }) : null
    }
    await showError('Soubor se nepodařilo uložit.', error)
    return null
  }
}

ipcMain.handle('document:open', async (event) => {
  if (!trusted(event)) return null
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Otevřít soubor',
    filters,
    properties: ['openFile'],
  })
  return canceled ? null : openFile(filePaths[0])
})

ipcMain.handle('document:save', async (event, input) => {
  if (
    !trusted(event) ||
    busy ||
    typeof input?.name !== 'string' ||
    typeof input.content !== 'string'
  ) {
    return null
  }
  busy = true
  try {
    return await saveFile(input)
  } finally {
    busy = false
  }
})

async function flushQueue() {
  if (opening) return
  opening = true
  try {
    while (listening && pending.length) {
      const file = await openFile(pending[0])
      if (!listening) break
      pending.shift()
      if (file) win.webContents.send('document:opened', file)
    }
  } finally {
    opening = false
  }
}

ipcMain.on('document:ready', (event) => {
  if (!trusted(event)) return
  listening = true
  void flushQueue()
})

function enqueue(filename) {
  if (!pending.includes(filename)) pending.push(filename)
  if (!ready) return
  if (!win) createWindow()
  if (win.isMinimized()) win.restore()
  win.focus()
  void flushQueue()
}

function argumentsToFiles(argv, cwd) {
  for (const arg of argv.slice(process.defaultApp ? 2 : 1)) {
    if (arg.startsWith('-')) continue
    // Linux desktop entries using %U may supply percent-encoded file URLs.
    let filename = arg
    if (/^file:/i.test(arg)) {
      try {
        const url = new URL(arg)
        if (url.hostname) continue
        filename = fileURLToPath(url)
      } catch {
        continue
      }
    }
    if (supported(filename)) enqueue(path.resolve(cwd, filename))
  }
}

async function openExternally(url) {
  if (!URL.canParse(url)) return
  const target = new URL(url)
  if (
    !['https:', 'http:', 'mailto:'].includes(target.protocol) ||
    target.username ||
    target.password
  )
    return
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    message: 'Otevřít odkaz ve výchozí aplikaci?',
    detail: target.href,
    buttons: ['Otevřít', 'Zrušit'],
    cancelId: 1,
  })
  if (response === 0) {
    await shell
      .openExternal(target.href)
      .catch(() => dialog.showErrorBox('Folio', 'Odkaz se nepodařilo otevřít.'))
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 830,
    minWidth: 480,
    minHeight: 420,
    title: 'Folio',
    icon: path.join(__dirname, 'icon.png'),
    show: false,
    backgroundColor: '#faf9f6',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
    },
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    void openExternally(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: 'Zavřít dokument s neuloženými změnami?',
      buttons: ['Pokračovat v psaní', 'Zavřít'],
      cancelId: 0,
    })
    if (choice === 1) event.preventDefault()
  })
  win.webContents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) listening = false
  })
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    listening = false
    win = undefined
  })
  void win.loadURL(entry)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('open-file', (event, filename) => {
    event.preventDefault()
    enqueue(filename)
  })
  app.on('second-instance', (_event, argv, cwd) => {
    argumentsToFiles(argv, cwd)
    if (!ready) return
    if (!win) createWindow()
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  argumentsToFiles(process.argv, process.cwd())
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app
    .whenReady()
    .then(async () => {
      await serveEditor()
      ready = true
      Menu.setApplicationMenu(
        process.platform === 'darwin'
          ? Menu.buildFromTemplate([
              { role: 'appMenu' },
              { role: 'editMenu' },
              { role: 'windowMenu' },
            ])
          : null,
      )
      createWindow()
      app.on('activate', () => {
        if (!win) createWindow()
      })
    })
    .catch((error) => {
      dialog.showErrorBox('Folio', 'Editor se nepodařilo načíst.\n' + error.message)
      app.quit()
    })
}
