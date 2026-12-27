const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

let mainWindow = null;
let isDocumentDirty = false;
let allowForceClose = false;
let isClosingDialogOpen = false;
let isSavingDialogOpen = false;
let isSavingToClose = false;

function destroyMainWindowSafely() {
  allowForceClose = true;
  isDocumentDirty = false;
  isClosingDialogOpen = false;
  isSavingToClose = false;
  setImmediate(() => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.destroy();
      }
    } catch {
      // Window already closed
    }
  });
}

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
      spellcheck: true,
    },
  });
  mainWindow.removeMenu();

  // Native Electron spellcheck right-click suggestions (only pops when right-clicking a misspelled word)
  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (!params.isEditable || !params.misspelledWord) return;
    const menuTemplate = [];
    if (params.dictionarySuggestions && params.dictionarySuggestions.length > 0) {
      params.dictionarySuggestions.slice(0, 6).forEach((suggestion) => {
        menuTemplate.push({
          label: `✓ ${suggestion}`,
          click: () => mainWindow?.webContents.replaceMisspelling(suggestion),
        });
      });
    } else {
      menuTemplate.push({ label: 'No suggestions found', enabled: false });
    }
    menuTemplate.push(
      { type: 'separator' },
      {
        label: `Add "${params.misspelledWord}" to Dictionary`,
        click: () => mainWindow?.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord),
      }
    );
    Menu.buildFromTemplate(menuTemplate).popup({ window: mainWindow });
  });

  const distHtml = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(distHtml);

  mainWindow.on('close', (e) => {
    if (allowForceClose || !isDocumentDirty) return;
    e.preventDefault();
    if (isClosingDialogOpen || isSavingToClose || isSavingDialogOpen) return;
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
          destroyMainWindowSafely();
        } else if (res.response === 0) {
          isSavingToClose = true;
          mainWindow.webContents.send('rfg:save-before-close');
        }
      })
      .catch(() => {
        isClosingDialogOpen = false;
        isSavingToClose = false;
        destroyMainWindowSafely();
      });
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    isClosingDialogOpen = false;
    isSavingDialogOpen = false;
    isSavingToClose = false;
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
  if (isSavingDialogOpen) return null;
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  isSavingDialogOpen = true;
  try {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Save ReportForge Document (.rfg)',
      defaultPath: defaultFileName || 'report.rfg',
      filters: [{ name: 'ReportForge Document', extensions: ['rfg', 'json'] }],
    });
    if (res.canceled || !res.filePath) {
      return null;
    }
    fs.writeFileSync(res.filePath, content, 'utf8');
    isDocumentDirty = false;
    return res.filePath;
  } catch (err) {
    console.error('Save dialog error:', err);
    return null;
  } finally {
    isSavingDialogOpen = false;
  }
});

ipcMain.on('rfg:confirm-close-now', () => {
  destroyMainWindowSafely();
});

ipcMain.on('rfg:cancel-close', () => {
  isSavingToClose = false;
  isClosingDialogOpen = false;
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
  if (!mainWindow || mainWindow.isDestroyed()) return null;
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
