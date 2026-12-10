const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rfgDesktop', {
  isElectron: true,
  chooseSyncFolder: () => ipcRenderer.invoke('rfg:choose-sync-folder'),
  syncLibraryFolder: (folderPath, localPayload) =>
    ipcRenderer.invoke('rfg:sync-folder', { folderPath, localPayload }),
  onOpenedFile: (cb) => ipcRenderer.on('rfg:opened-file', (_event, payload) => cb(payload)),
});
