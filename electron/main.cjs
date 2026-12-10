const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

let mainWindow = null;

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
      try {
        const content = fs.readFileSync(fileToOpen, 'utf8');
        mainWindow.webContents.send('rfg:opened-file', { filePath: fileToOpen, content });
      } catch {
        // ignore read error
      }
    });
  }
}

app.whenReady().then(() => {
  const cliFile = process.argv.find((arg) => arg.endsWith('.rfg') || arg.endsWith('.rgen.json'));
  createWindow(cliFile);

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
