const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

let mainWindow = null;
let isDocumentDirty = false;
let allowForceClose = false;
let isClosingDialogOpen = false;

function dispatchOpenedFile(targetWin, filePath) {
  if (!targetWin || !filePath || !fs.existsSync(filePath)) return;
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) return;
  const lower = filePath.toLowerCase();
  try {
    if (lower.endsWith('.rfg') || lower.endsWith('.rgen.json')) {
      const content = fs.readFileSync(filePath, 'utf8');
      targetWin.webContents.send('rfg:opened-file', { filePath, content });
    } else {
      const buf = fs.readFileSync(filePath);
      targetWin.webContents.send('rfg:opened-external-file', {
        filePath,
        fileName: path.basename(filePath),
        base64: buf.toString('base64'),
      });
    }
  } catch {
    // ignore read error
  }
}

function extractCliFilePath(argv) {
  return argv.find(
    (arg) =>
      arg &&
      !arg.startsWith('-') &&
      /\.(rfg|rgen\.json|pdf|docx|xlsx|xls|csv|tsv|png|jpe?g|webp|bmp|gif|txt|md|html?)$/i.test(arg) &&
      fs.existsSync(arg)
  );
}

function createWindow(fileToOpen) {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'ReportForge Studio',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.removeMenu();

  const distHtml = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(distHtml);

  mainWindow.on('close', (e) => {
    if (allowForceClose || !isDocumentDirty) return;
    e.preventDefault();
    if (isClosingDialogOpen) return;
    isClosingDialogOpen = true;
    dialog
      .showMessageBox(mainWindow, {
        type: 'warning',
        buttons: ['Save .RFG & Close', 'Discard Changes & Close', 'Cancel'],
        defaultId: 0,
        cancelId: 2,
        title: 'Unsaved Changes',
        message: 'Save changes to your report before closing ReportForge Studio?',
        detail: 'Your document has unsaved edits. Save your .rfg file or discard changes explicitly.',
      })
      .then((res) => {
        isClosingDialogOpen = false;
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (res.response === 1) {
          allowForceClose = true;
          isDocumentDirty = false;
          // destroy() bypasses any lingering renderer beforeunload/WASM workers cleanly
          mainWindow.destroy();
        } else if (res.response === 0) {
          mainWindow.webContents.send('rfg:save-before-close');
        }
      })
      .catch(() => {
        isClosingDialogOpen = false;
        if (mainWindow && !mainWindow.isDestroyed()) {
          allowForceClose = true;
          mainWindow.destroy();
        }
      });
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    isClosingDialogOpen = false;
    allowForceClose = false;
    isDocumentDirty = false;
  });

  if (fileToOpen && fs.existsSync(fileToOpen)) {
    mainWindow.webContents.once('did-finish-load', () => {
      dispatchOpenedFile(mainWindow, fileToOpen);
    });
  }
}

ipcMain.on('rfg:set-dirty-state', (_event, dirty) => {
  isDocumentDirty = Boolean(dirty);
});

ipcMain.handle('rfg:save-file-dialog', async (_event, { defaultFileName, content }) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save ReportForge Document (.rfg)',
    defaultPath: defaultFileName || 'report.rfg',
    filters: [{ name: 'ReportForge Document', extensions: ['rfg', 'json'] }],
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, content, 'utf8');
  isDocumentDirty = false;
  return res.filePath;
});

ipcMain.on('rfg:confirm-close-now', () => {
  allowForceClose = true;
  isDocumentDirty = false;
  isClosingDialogOpen = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.destroy();
  }
});

app.whenReady().then(() => {
  const cliFile = extractCliFilePath(process.argv.slice(1));
  createWindow(cliFile);

  app.on('open-file', (ev, filePath) => {
    ev.preventDefault();
    if (mainWindow) {
      dispatchOpenedFile(mainWindow, filePath);
    } else {
      createWindow(filePath);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('rfg:choose-sync-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Shared LAN / USB Folder for Template Auto-Sync',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0];
});

ipcMain.handle('rfg:sync-folder', async (_event, { folderPath, localPayload }) => {
  if (!folderPath) throw new Error('No folder selected');
  const targetFile = path.join(folderPath, 'reportforge_shared_library.rfg-lib.json');
  let remoteContent = null;
  if (fs.existsSync(targetFile)) {
    remoteContent = fs.readFileSync(targetFile, 'utf8');
  }
  if (localPayload) {
    fs.writeFileSync(targetFile, localPayload, 'utf8');
  }
  return { targetFile, remoteContent };
});

ipcMain.handle('rfg:open-external-dialog', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open External File with ReportForge Studio',
    properties: ['openFile'],
    filters: [
      {
        name: 'All Supported Documents & Reports',
        extensions: ['rfg', 'json', 'pdf', 'docx', 'xlsx', 'xls', 'csv', 'tsv', 'png', 'jpg', 'jpeg', 'webp', 'txt', 'md', 'html'],
      },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const filePath = res.filePaths[0];
  const buf = fs.readFileSync(filePath);
  return {
    filePath,
    fileName: path.basename(filePath),
    base64: buf.toString('base64'),
  };
});

ipcMain.handle('rfg:open-path-external', async (_event, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return false;
  await shell.openPath(filePath);
  return true;
});

ipcMain.handle('rfg:save-pdf', async (_event, { defaultFileName }) => {
  if (!mainWindow) return null;
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save High-Fidelity PDF',
    defaultPath: defaultFileName || 'report.pdf',
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return null;
  const pdfBuffer = await mainWindow.webContents.printToPDF({
    printBackground: true,
    preferCSSPageSize: true,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  });
  fs.writeFileSync(res.filePath, pdfBuffer);
  return res.filePath;
});
