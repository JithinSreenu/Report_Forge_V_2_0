const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rfgDesktop', {
  isElectron: true,
  chooseSyncFolder: () => ipcRenderer.invoke('rfg:choose-sync-folder'),
  syncLibraryFolder: (folderPath, localPayload) =>
    ipcRenderer.invoke('rfg:sync-folder', { folderPath, localPayload }),
  onOpenedFile: (cb) => ipcRenderer.on('rfg:opened-file', (_event, payload) => cb(payload)),
  onOpenedExternalFile: (cb) => ipcRenderer.on('rfg:opened-external-file', (_event, payload) => cb(payload)),
  openExternalFileDialog: () => ipcRenderer.invoke('rfg:open-external-dialog'),
  openPathWithSystemApp: (filePath) => ipcRenderer.invoke('rfg:open-path-external', filePath),
  setDirtyState: (dirty) => ipcRenderer.send('rfg:set-dirty-state', dirty),
  saveFileDialog: (defaultFileName, content) =>
    ipcRenderer.invoke('rfg:save-file-dialog', { defaultFileName, content }),
  onSaveBeforeClose: (cb) => ipcRenderer.on('rfg:save-before-close', () => cb()),
  confirmCloseNow: () => ipcRenderer.send('rfg:confirm-close-now'),
  savePdfDirect: (defaultFileName) => ipcRenderer.invoke('rfg:save-pdf', { defaultFileName }),
});
