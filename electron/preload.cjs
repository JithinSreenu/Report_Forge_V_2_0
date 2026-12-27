const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rfgDesktop', {
  isElectron: true,
  chooseSyncFolder: () => ipcRenderer.invoke('rfg:choose-sync-folder'),
  syncLibraryFolder: (folderPath, localPayload) =>
    ipcRenderer.invoke('rfg:sync-folder', { folderPath, localPayload }),
  onOpenedFile: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('rfg:opened-file', handler);
    return () => ipcRenderer.removeListener('rfg:opened-file', handler);
  },
  onOpenedExternalFile: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('rfg:opened-external-file', handler);
    return () => ipcRenderer.removeListener('rfg:opened-external-file', handler);
  },
  openExternalFileDialog: () => ipcRenderer.invoke('rfg:open-external-dialog'),
  openPathWithSystemApp: (filePath) => ipcRenderer.invoke('rfg:open-path-external', filePath),
  setDirtyState: (dirty) => ipcRenderer.send('rfg:set-dirty-state', dirty),
  saveFileDialog: (defaultFileName, content) =>
    ipcRenderer.invoke('rfg:save-file-dialog', { defaultFileName, content }),
  onSaveBeforeClose: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('rfg:save-before-close', handler);
    return () => ipcRenderer.removeListener('rfg:save-before-close', handler);
  },
  confirmCloseNow: () => ipcRenderer.send('rfg:confirm-close-now'),
  cancelClose: () => ipcRenderer.send('rfg:cancel-close'),
  savePdfDirect: (defaultFileName) => ipcRenderer.invoke('rfg:save-pdf', { defaultFileName }),
});
