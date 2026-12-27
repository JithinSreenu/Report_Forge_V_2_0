import type { SavedTemplateItem } from '../types/document';
import {
  loadTemplateClasses,
  loadTemplateLibrary,
  mergeImportedTemplateBundle,
} from './templateLibrary';

interface DesktopBridge {
  isElectron?: boolean;
  chooseSyncFolder: () => Promise<string | null>;
  syncLibraryFolder: (
    folderPath: string,
    localPayload: string
  ) => Promise<{ targetFile: string; remoteContent: string | null }>;
  onOpenedFile?: (cb: (payload: { filePath: string; content: string }) => void) => (() => void) | void;
  onOpenedExternalFile?: (cb: (payload: { filePath: string; fileName: string; base64: string }) => void) => (() => void) | void;
  openExternalFileDialog?: () => Promise<{ filePath: string; fileName: string; base64: string } | null>;
  openPathWithSystemApp?: (filePath: string) => Promise<boolean>;
  setDirtyState?: (dirty: boolean) => void;
  saveFileDialog?: (defaultFileName: string, content: string) => Promise<string | null>;
  onSaveBeforeClose?: (cb: () => void) => (() => void) | void;
  confirmCloseNow?: () => void;
  cancelClose?: () => void;
  savePdfDirect?: (defaultFileName: string) => Promise<string | null>;
}

declare global {
  interface Window {
    rfgDesktop?: DesktopBridge;
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }
}

const SYNC_FOLDER_PATH_KEY = 'reportforge_sync_folder_path_v1';

export interface SyncFolderResult {
  mode: 'electron' | 'browser-fs';
  folderLabel: string;
  addedCount: number;
  items: SavedTemplateItem[];
  classes: string[];
}

export async function syncLibraryWithSharedFolder(): Promise<SyncFolderResult> {
  const localItems = loadTemplateLibrary();
  const localClasses = loadTemplateClasses();
  const bundlePayload = JSON.stringify(
    {
      format: 'ReportForge-Template-Library',
      version: '1.1',
      syncedAt: new Date().toISOString(),
      classes: localClasses,
      items: localItems,
    },
    null,
    2
  );

  // 1. Electron Desktop .exe native LAN/local folder sync
  if (window.rfgDesktop?.isElectron) {
    let folderPath = localStorage.getItem(SYNC_FOLDER_PATH_KEY);
    if (!folderPath) {
      folderPath = await window.rfgDesktop.chooseSyncFolder();
      if (!folderPath) throw new Error('Folder selection cancelled.');
      localStorage.setItem(SYNC_FOLDER_PATH_KEY, folderPath);
    }

    const res = await window.rfgDesktop.syncLibraryFolder(folderPath, bundlePayload);
    if (res.remoteContent) {
      const merged = mergeImportedTemplateBundle(res.remoteContent);
      // Push merged back to shared file
      const mergedPayload = JSON.stringify(
        {
          format: 'ReportForge-Template-Library',
          version: '1.1',
          syncedAt: new Date().toISOString(),
          classes: merged.classes,
          items: merged.items,
        },
        null,
        2
      );
      await window.rfgDesktop.syncLibraryFolder(folderPath, mergedPayload);
      return {
        mode: 'electron',
        folderLabel: folderPath,
        addedCount: merged.addedCount,
        items: merged.items,
        classes: merged.classes,
      };
    }

    return {
      mode: 'electron',
      folderLabel: folderPath,
      addedCount: 0,
      items: localItems,
      classes: localClasses,
    };
  }

  // 2. Modern Edge/Chrome File System Access API (works offline in browser!)
  if (typeof window.showDirectoryPicker === 'function') {
    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    const fileName = 'reportforge_shared_library.rfg-lib.json';
    let addedCount = 0;
    let finalItems = localItems;
    let finalClasses = localClasses;

    try {
      const existingHandle = await dirHandle.getFileHandle(fileName);
      const file = await existingHandle.getFile();
      const remoteText = await file.text();
      if (remoteText.trim()) {
        const merged = mergeImportedTemplateBundle(remoteText);
        addedCount = merged.addedCount;
        finalItems = merged.items;
        finalClasses = merged.classes;
      }
    } catch {
      // File doesn't exist yet in folder — will create it below
    }

    const writeHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await writeHandle.createWritable();
    await writable.write(
      JSON.stringify(
        {
          format: 'ReportForge-Template-Library',
          version: '1.1',
          syncedAt: new Date().toISOString(),
          classes: finalClasses,
          items: finalItems,
        },
        null,
        2
      )
    );
    await writable.close();

    return {
      mode: 'browser-fs',
      folderLabel: dirHandle.name || 'Shared Folder',
      addedCount,
      items: finalItems,
      classes: finalClasses,
    };
  }

  throw new Error(
    'Direct folder access is not supported in this browser context. Use "Export Shared Pack" / "Import Shared Pack" or run inside Edge/Chrome/Electron Desktop.'
  );
}
