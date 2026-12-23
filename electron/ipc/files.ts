import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import {
  IPC,
  type AppState,
  type OpenResult,
  type PickedImage,
  type PickImagesResult,
  type RecentProject,
  type RecoverySnapshot,
  type RecoveryWriteResult,
  type SaveResult,
} from '../../src/shared/ipc';

interface SettingsFile {
  recentProjects: RecentProject[];
  lastProjectPath: string | null;
}

const MAX_RECENT = 10;
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** Test-only directory: when set, native dialogs are answered deterministically. */
const testDir = process.env.MINDSPACE_TEST_DIR ? path.resolve(process.env.MINDSPACE_TEST_DIR) : '';

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}
function recoveryPath(): string {
  return path.join(app.getPath('userData'), 'recovery.json');
}

function isRecent(value: unknown): value is RecentProject {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.path === 'string' && typeof v.name === 'string' && typeof v.openedAt === 'number';
}

async function readSettings(): Promise<SettingsFile> {
  try {
    const raw = await fs.readFile(settingsPath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<SettingsFile>;
    return {
      recentProjects: Array.isArray(parsed.recentProjects)
        ? parsed.recentProjects.filter(isRecent).slice(0, MAX_RECENT)
        : [],
      lastProjectPath: typeof parsed.lastProjectPath === 'string' ? parsed.lastProjectPath : null,
    };
  } catch {
    return { recentProjects: [], lastProjectPath: null };
  }
}

async function writeSettings(settings: SettingsFile): Promise<void> {
  await atomicWrite(settingsPath(), JSON.stringify(settings, null, 2));
}

async function readRecovery(): Promise<RecoverySnapshot | null> {
  try {
    const raw = await fs.readFile(recoveryPath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<RecoverySnapshot>;
    if (typeof parsed.content !== 'string') return null;
    return {
      content: parsed.content,
      projectPath: typeof parsed.projectPath === 'string' ? parsed.projectPath : null,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

/** Write a file atomically (temp file + fsync + rename) so a crash never leaves half a project. */
export async function atomicWrite(filePath: string, data: string | Buffer): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  let handle: Awaited<ReturnType<typeof fs.open>> | null = null;
  try {
    handle = await fs.open(tmp, 'w');
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.rename(tmp, filePath);
  } catch (err) {
    if (handle) {
      try {
        await handle.close();
      } catch {
        /* ignore */
      }
    }
    try {
      await fs.rm(tmp, { force: true });
    } catch {
      /* ignore */
    }
    throw err;
  }
}

function focusedWindow(): BrowserWindow | null {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function safeFileName(name: string, fallback: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

function withExtension(filePath: string, ext: string): string {
  return filePath.toLowerCase().endsWith(ext) ? filePath : `${filePath}${ext}`;
}

async function pickTestProject(): Promise<string | null> {
  const preferred = path.join(testDir, 'open.mindspace');
  if (existsSync(preferred)) return preferred;
  try {
    const entries = await fs.readdir(testDir);
    const found = entries.find((n) => n.toLowerCase().endsWith('.mindspace'));
    return found ? path.join(testDir, found) : null;
  } catch {
    return null;
  }
}

async function readProjectFile(filePath: string): Promise<OpenResult> {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return { canceled: false, path: filePath, content };
  } catch (err) {
    return { canceled: false, error: `无法读取项目文件：${errorMessage(err)}` };
  }
}

async function pickImagesFromPaths(filePaths: string[]): Promise<PickImagesResult> {
  const images: PickedImage[] = [];
  for (const filePath of filePaths) {
    const ext = path.extname(filePath).toLowerCase();
    const mime = IMAGE_MIME[ext];
    if (!mime) {
      return { canceled: false, images: [], error: `不支持的图片格式：${path.basename(filePath)}` };
    }
    try {
      const stat = await fs.stat(filePath);
      if (stat.size > MAX_IMAGE_BYTES) {
        return {
          canceled: false,
          images: [],
          error: `图片 ${path.basename(filePath)} 超过 30MB 限制，请压缩后再导入`,
        };
      }
      const buffer = await fs.readFile(filePath);
      images.push({
        name: path.basename(filePath),
        mime,
        dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
        size: stat.size,
      });
    } catch (err) {
      return { canceled: false, images: [], error: `读取图片失败：${errorMessage(err)}` };
    }
  }
  return { canceled: false, images };
}

async function defaultSavePath(suggestedName: string): Promise<string> {
  let dir: string;
  try {
    dir = app.getPath('documents');
  } catch {
    dir = app.getPath('home');
  }
  return path.join(dir, safeFileName(suggestedName, '未命名'));
}

export function registerFileHandlers(): void {
  ipcMain.handle(IPC.getAppState, async (): Promise<AppState> => {
    const settings = await readSettings();
    const recentProjects = settings.recentProjects.filter((r) => existsSync(r.path));
    return {
      version: app.getVersion(),
      platform: process.platform,
      recentProjects,
      lastProjectPath:
        settings.lastProjectPath && existsSync(settings.lastProjectPath)
          ? settings.lastProjectPath
          : null,
      recovery: await readRecovery(),
    };
  });

  ipcMain.handle(IPC.openProjectDialog, async (): Promise<OpenResult> => {
    if (testDir) {
      const picked = await pickTestProject();
      if (!picked) return { canceled: true };
      return readProjectFile(picked);
    }
    const win = focusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '打开 MindSpace 项目',
      properties: ['openFile'],
      filters: [
        { name: 'MindSpace 项目', extensions: ['mindspace'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    return readProjectFile(result.filePaths[0]);
  });

  ipcMain.handle(IPC.openProjectPath, async (_event, filePath: unknown): Promise<OpenResult> => {
    if (typeof filePath !== 'string' || filePath.length === 0) {
      return { canceled: false, error: '无效的项目路径' };
    }
    return readProjectFile(filePath);
  });

  ipcMain.handle(
    IPC.saveProject,
    async (_event, filePath: unknown, content: unknown, suggestedName: unknown): Promise<SaveResult> => {
      try {
        if (typeof content !== 'string') return { canceled: false, error: '无效的项目内容' };
        let target = typeof filePath === 'string' && filePath.length > 0 ? filePath : null;
        if (!target) {
          if (testDir) {
            target = path.join(testDir, safeFileName(String(suggestedName ?? '未命名'), '未命名'));
          } else {
            const win = focusedWindow();
            const options: Electron.SaveDialogOptions = {
              title: '保存 MindSpace 项目',
              defaultPath: await defaultSavePath(String(suggestedName ?? '未命名.mindspace')),
              filters: [{ name: 'MindSpace 项目', extensions: ['mindspace'] }],
            };
            const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
            if (result.canceled || !result.filePath) return { canceled: true };
            target = result.filePath;
          }
        }
        target = withExtension(target, '.mindspace');
        await atomicWrite(target, content);
        return { canceled: false, path: target };
      } catch (err) {
        return { canceled: false, error: `保存失败：${errorMessage(err)}` };
      }
    },
  );

  ipcMain.handle(
    IPC.saveProjectAs,
    async (_event, content: unknown, suggestedName: unknown): Promise<SaveResult> => {
      try {
        if (typeof content !== 'string') return { canceled: false, error: '无效的项目内容' };
        let target: string | null = null;
        if (testDir) {
          target = path.join(testDir, safeFileName(String(suggestedName ?? '未命名'), '未命名'));
        } else {
          const win = focusedWindow();
          const options: Electron.SaveDialogOptions = {
            title: '项目另存为',
            defaultPath: await defaultSavePath(String(suggestedName ?? '未命名.mindspace')),
            filters: [{ name: 'MindSpace 项目', extensions: ['mindspace'] }],
          };
          const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
          if (result.canceled || !result.filePath) return { canceled: true };
          target = result.filePath;
        }
        target = withExtension(target, '.mindspace');
        await atomicWrite(target, content);
        return { canceled: false, path: target };
      } catch (err) {
        return { canceled: false, error: `另存失败：${errorMessage(err)}` };
      }
    },
  );

  ipcMain.handle(
    IPC.writeRecovery,
    async (_event, content: unknown, projectPath: unknown): Promise<RecoveryWriteResult> => {
      try {
        if (typeof content !== 'string') return { ok: false, error: '无效的恢复内容' };
        const snapshot: RecoverySnapshot = {
          content,
          projectPath: typeof projectPath === 'string' ? projectPath : null,
          updatedAt: Date.now(),
        };
        await atomicWrite(recoveryPath(), JSON.stringify(snapshot));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: errorMessage(err) };
      }
    },
  );

  ipcMain.handle(IPC.clearRecovery, async (): Promise<void> => {
    try {
      await fs.rm(recoveryPath(), { force: true });
    } catch {
      /* ignore */
    }
  });

  ipcMain.handle(IPC.addRecent, async (_event, filePath: unknown, name: unknown): Promise<RecentProject[]> => {
    if (typeof filePath !== 'string' || filePath.length === 0) return (await readSettings()).recentProjects;
    const settings = await readSettings();
    const entry: RecentProject = {
      path: filePath,
      name: typeof name === 'string' && name.length > 0 ? name : path.basename(filePath, '.mindspace'),
      openedAt: Date.now(),
    };
    const recent = [entry, ...settings.recentProjects.filter((r) => r.path !== filePath)].slice(0, MAX_RECENT);
    await writeSettings({ recentProjects: recent, lastProjectPath: filePath });
    return recent;
  });

  ipcMain.handle(IPC.removeRecent, async (_event, filePath: unknown): Promise<RecentProject[]> => {
    const settings = await readSettings();
    const recent = settings.recentProjects.filter((r) => r.path !== filePath);
    const lastProjectPath = settings.lastProjectPath === filePath ? null : settings.lastProjectPath;
    await writeSettings({ recentProjects: recent, lastProjectPath });
    return recent;
  });

  ipcMain.handle(IPC.pickImages, async (): Promise<PickImagesResult> => {
    try {
      if (testDir) {
        const imagesDir = path.join(testDir, 'images');
        let names: string[] = [];
        try {
          names = (await fs.readdir(imagesDir)).sort();
        } catch {
          names = [];
        }
        const paths = names
          .filter((n) => IMAGE_MIME[path.extname(n).toLowerCase()])
          .map((n) => path.join(imagesDir, n));
        if (paths.length === 0) return { canceled: true, images: [] };
        return pickImagesFromPaths(paths);
      }
      const win = focusedWindow();
      const options: Electron.OpenDialogOptions = {
        title: '插入图片',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: '图片 (PNG / JPG / JPEG / WebP)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      };
      const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) return { canceled: true, images: [] };
      return pickImagesFromPaths(result.filePaths);
    } catch (err) {
      return { canceled: false, images: [], error: `选择图片失败：${errorMessage(err)}` };
    }
  });

  ipcMain.handle(IPC.savePng, async (_event, dataUrl: unknown, suggestedName: unknown): Promise<SaveResult> => {
    try {
      if (typeof dataUrl !== 'string') return { canceled: false, error: '无效的图片数据' };
      const match = /^data:image\/png;base64,(.+)$/.exec(dataUrl);
      if (!match) return { canceled: false, error: '图片数据格式不正确' };
      const buffer = Buffer.from(match[1], 'base64');
      let target: string | null = null;
      if (testDir) {
        target = path.join(testDir, safeFileName(String(suggestedName ?? '导出.png'), '导出.png'));
      } else {
        const win = focusedWindow();
        const options: Electron.SaveDialogOptions = {
          title: '导出 PNG',
          defaultPath: await defaultSavePath(String(suggestedName ?? 'MindSpace-导出.png')),
          filters: [{ name: 'PNG 图片', extensions: ['png'] }],
        };
        const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
        if (result.canceled || !result.filePath) return { canceled: true };
        target = result.filePath;
      }
      target = withExtension(target, '.png');
      await atomicWrite(target, buffer);
      return { canceled: false, path: target };
    } catch (err) {
      return { canceled: false, error: `PNG 导出失败：${errorMessage(err)}` };
    }
  });

  ipcMain.handle(IPC.savePdf, async (_event, base64: unknown, suggestedName: unknown): Promise<SaveResult> => {
    try {
      if (typeof base64 !== 'string' || base64.length === 0) return { canceled: false, error: '无效的 PDF 数据' };
      const buffer = Buffer.from(base64, 'base64');
      if (buffer.length < 5 || buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
        return { canceled: false, error: 'PDF 数据格式不正确' };
      }
      let target: string | null = null;
      if (testDir) {
        target = path.join(testDir, safeFileName(String(suggestedName ?? '导出.pdf'), '导出.pdf'));
      } else {
        const win = focusedWindow();
        const options: Electron.SaveDialogOptions = {
          title: '导出 PDF',
          defaultPath: await defaultSavePath(String(suggestedName ?? 'MindSpace-导出.pdf')),
          filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
        };
        const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
        if (result.canceled || !result.filePath) return { canceled: true };
        target = result.filePath;
      }
      target = withExtension(target, '.pdf');
      await atomicWrite(target, buffer);
      return { canceled: false, path: target };
    } catch (err) {
      return { canceled: false, error: `PDF 导出失败：${errorMessage(err)}` };
    }
  });
}
