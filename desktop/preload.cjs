const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('folioDesktop', {
  open: () => ipcRenderer.invoke('document:open'),
  save: (input) => ipcRenderer.invoke('document:save', input),
  onOpen(callback) {
    const listener = (_event, file) => callback(file)
    ipcRenderer.on('document:opened', listener)
    ipcRenderer.send('document:ready')
    return () => ipcRenderer.removeListener('document:opened', listener)
  },
})
