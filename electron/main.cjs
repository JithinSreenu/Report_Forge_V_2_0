const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

let mainWindow = null;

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

  if (fileToOpen && fs.existsSync(fileToOpen)) {
    mainWindow.webContents.once('did-finish-load', () => {
      dispatchOpenedFile(mainWindow, fileToOpen);
    });
  }
}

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
