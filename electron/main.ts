import { app, BrowserWindow, Menu, ipcMain } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { IPC } from '../src/shared/ipc';
import { registerFileHandlers } from './ipc/files';

const isTest = Boolean(process.env.MINDSPACE_TEST_DIR);
if (process.env.MINDSPACE_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.MINDSPACE_USER_DATA));
}

const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? '';
const isDev = !app.isPackaged && devServerUrl.length > 0;

let mainWindow: BrowserWindow | null = null;
let allowClose = false;
let closeFallback: NodeJS.Timeout | null = null;

function clearCloseFallback(): void {
  if (closeFallback) {
    clearTimeout(closeFallback);
    closeFallback = null;
  }
}

function createWindow(): void {
  const iconPath = path.join(app.getAppPath(), 'build', 'icon.png');
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    backgroundColor: '#F5F6FA',
    title: 'MindSpace',
    icon: isDev && existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  mainWindow = win;
  allowClose = false;

  win.once('ready-to-show', () => {
    win.show();
  });

  // Let the renderer flush pending saves before the window is actually closed.
  win.on('close', (event) => {
    if (allowClose) return;
    event.preventDefault();
    if (win.webContents.isDestroyed()) {
      allowClose = true;
      win.close();
      return;
    }
    win.webContents.send(IPC.beforeClose);
    clearCloseFallback();
    closeFallback = setTimeout(() => {
      // Never trap the user in a hung renderer.
      allowClose = true;
      if (!win.isDestroyed()) win.close();
    }, 6000);
  });

  win.on('closed', () => {
    clearCloseFallback();
    if (mainWindow === win) mainWindow = null;
  });

  // Harden navigation: this app never opens remote content in-window.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? url.startsWith(devServerUrl) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });

  if (isDev) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function registerAppHandlers(): void {
  ipcMain.on(IPC.setTitle, (event, title: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && typeof title === 'string') win.setTitle(title);
  });

  ipcMain.on(IPC.setDirty, () => {
    // Reserved for future taskbar/dock integration; title is handled via setTitle.
  });

  ipcMain.on(IPC.confirmClose, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    clearCloseFallback();
    allowClose = true;
    win.close();
  });

  ipcMain.on(IPC.cancelClose, () => {
    clearCloseFallback();
    allowClose = false;
  });
}

if (isTest || app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.mindspace.app');
    Menu.setApplicationMenu(null);
    registerAppHandlers();
    registerFileHandlers();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
} else {
  app.quit();
}
