import { app, BrowserWindow, Menu, ipcMain, type MenuItemConstructorOptions } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { IPC, isNativeEditCommand, type MenuCommand } from '../src/shared/ipc';
import { registerFileHandlers } from './ipc/files';

const isTest = Boolean(process.env.MINDSPACE_TEST_DIR);
if (process.env.MINDSPACE_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.MINDSPACE_USER_DATA));
}

const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? '';
const isDev = !app.isPackaged && devServerUrl.length > 0;
const isMac = process.platform === 'darwin';

let mainWindow: BrowserWindow | null = null;
let allowClose = false;
let closeFallback: NodeJS.Timeout | null = null;
let quitRequested = false;

function clearCloseFallback(): void {
  if (closeFallback) {
    clearTimeout(closeFallback);
    closeFallback = null;
  }
}

function sendMenuCommand(command: MenuCommand): void {
  const focused = BrowserWindow.getFocusedWindow() ?? mainWindow;
  if (!focused) {
    // Keep the macOS menu useful while the app is running without a window.
    createWindow();
    const created = mainWindow;
    if (created) {
      created.webContents.once('did-finish-load', () => {
        if (!created.isDestroyed()) created.webContents.send(IPC.menuCommand, command);
      });
    }
    return;
  }
  if (focused.webContents.isLoading()) {
    focused.webContents.once('did-finish-load', () => {
      if (!focused.isDestroyed()) focused.webContents.send(IPC.menuCommand, command);
    });
    return;
  }
  focused.webContents.send(IPC.menuCommand, command);
}

function buildMacMenu(): Menu {
  const commandItem = (
    label: string,
    command: MenuCommand,
    accelerator?: string,
  ): MenuItemConstructorOptions => ({
    label,
    ...(accelerator ? { accelerator } : {}),
    click: () => sendMenuCommand(command),
  });

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'MindSpace',
      submenu: [
        { role: 'about', label: '关于 MindSpace' },
        { type: 'separator' },
        { role: 'services', label: '服务', submenu: [] },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 MindSpace', accelerator: 'Command+H' },
        { role: 'hideOthers', label: '隐藏其他', accelerator: 'Command+Alt+H' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 MindSpace', accelerator: 'Command+Q' },
      ],
    },
    {
      label: '文件',
      submenu: [
        commandItem('新建项目', 'new', 'Command+N'),
        commandItem('打开项目…', 'open', 'Command+O'),
        { type: 'separator' },
        commandItem('保存项目', 'save', 'Command+S'),
        commandItem('另存为…', 'saveAs', 'Command+Shift+S'),
        { type: 'separator' },
        commandItem('导出为 PNG 图片…', 'exportPng'),
        commandItem('导出为 PDF 文档…', 'exportPdf'),
        { type: 'separator' },
        { role: 'close', label: '关闭窗口', accelerator: 'Command+W' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        commandItem('撤销', 'undo', 'Command+Z'),
        commandItem('重做', 'redo', 'Command+Shift+Z'),
        { type: 'separator' },
        commandItem('剪切', 'cut', 'Command+X'),
        commandItem('复制', 'copy', 'Command+C'),
        commandItem('粘贴', 'paste', 'Command+V'),
        commandItem('复制一份（原位偏移）', 'duplicate', 'Command+D'),
        commandItem('删除', 'delete'),
        { type: 'separator' },
        commandItem('全选', 'selectAll', 'Command+A'),
      ],
    },
    {
      label: '视图',
      submenu: [
        commandItem('放大', 'zoomIn', 'Command+='),
        commandItem('缩小', 'zoomOut', 'Command+-'),
        commandItem('适应全部内容', 'fitView', 'Command+0'),
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化', accelerator: 'Command+M' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' },
      ],
    },
    {
      label: '帮助',
      submenu: [commandItem('快捷键与鼠标操作', 'shortcuts', 'Command+/')],
    },
  ];

  return Menu.buildFromTemplate(template);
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
    quitRequested = false;
  });

  ipcMain.on(IPC.nativeEdit, (event, command: unknown) => {
    if (!isNativeEditCommand(command)) return;
    const contents = event.sender;
    switch (command) {
      case 'undo':
        contents.undo();
        break;
      case 'redo':
        contents.redo();
        break;
      case 'cut':
        contents.cut();
        break;
      case 'copy':
        contents.copy();
        break;
      case 'paste':
        contents.paste();
        break;
      case 'delete':
        contents.delete();
        break;
      case 'selectAll':
        contents.selectAll();
        break;
    }
  });
}

if (isTest || app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('before-quit', () => {
    quitRequested = true;
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.mindspace.app');
    Menu.setApplicationMenu(isMac ? buildMacMenu() : null);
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
    // macOS apps stay in the Dock after the last window closes; Cmd+Q still quits.
    if (!isMac || quitRequested) app.quit();
  });
} else {
  app.quit();
}
