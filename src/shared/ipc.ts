/**
 * IPC contract shared between the Electron main process, the preload script
 * and the renderer. Keep this file free of runtime dependencies.
 */

export const IPC = {
  getAppState: 'app:get-state',
  openProjectDialog: 'project:open-dialog',
  openProjectPath: 'project:open-path',
  saveProject: 'project:save',
  saveProjectAs: 'project:save-as',
  writeRecovery: 'project:write-recovery',
  clearRecovery: 'project:clear-recovery',
  addRecent: 'project:add-recent',
  removeRecent: 'project:remove-recent',
  pickImages: 'dialog:pick-images',
  savePng: 'export:save-png',
  savePdf: 'export:save-pdf',
  setTitle: 'app:set-title',
  setDirty: 'app:set-dirty',
  confirmClose: 'app:confirm-close',
  cancelClose: 'app:cancel-close',
  beforeClose: 'app:before-close',
  menuCommand: 'menu:command',
  nativeEdit: 'app:native-edit',
} as const;

/** Commands sent from the native macOS application menu to the renderer. */
export const MENU_COMMANDS = [
  'new',
  'open',
  'save',
  'saveAs',
  'undo',
  'redo',
  'cut',
  'copy',
  'paste',
  'duplicate',
  'delete',
  'selectAll',
  'zoomIn',
  'zoomOut',
  'fitView',
  'exportPng',
  'exportPdf',
  'shortcuts',
] as const;
export type MenuCommand = (typeof MENU_COMMANDS)[number];

/** Native text-editing commands executed by the focused webContents. */
export const NATIVE_EDIT_COMMANDS = ['undo', 'redo', 'cut', 'copy', 'paste', 'delete', 'selectAll'] as const;
export type NativeEditCommand = (typeof NATIVE_EDIT_COMMANDS)[number];

export function isMenuCommand(value: unknown): value is MenuCommand {
  return typeof value === 'string' && (MENU_COMMANDS as readonly string[]).includes(value);
}

export function isNativeEditCommand(value: unknown): value is NativeEditCommand {
  return typeof value === 'string' && (NATIVE_EDIT_COMMANDS as readonly string[]).includes(value);
}

export interface RecentProject {
  path: string;
  name: string;
  openedAt: number;
}

export interface RecoverySnapshot {
  content: string;
  projectPath: string | null;
  updatedAt: number;
}

export interface AppState {
  version: string;
  platform: string;
  recentProjects: RecentProject[];
  lastProjectPath: string | null;
  recovery: RecoverySnapshot | null;
}

export interface OpenResult {
  canceled: boolean;
  path?: string;
  content?: string;
  error?: string;
}

export interface SaveResult {
  canceled: boolean;
  path?: string;
  error?: string;
}

export interface PickedImage {
  name: string;
  mime: string;
  dataUrl: string;
  size: number;
}

export interface PickImagesResult {
  canceled: boolean;
  images: PickedImage[];
  error?: string;
}

export interface RecoveryWriteResult {
  ok: boolean;
  error?: string;
}

export interface MindSpaceAPI {
  getAppState(): Promise<AppState>;
  openProjectDialog(): Promise<OpenResult>;
  openProjectPath(filePath: string): Promise<OpenResult>;
  saveProject(filePath: string | null, content: string, suggestedName: string): Promise<SaveResult>;
  saveProjectAs(content: string, suggestedName: string): Promise<SaveResult>;
  writeRecovery(content: string, projectPath: string | null): Promise<RecoveryWriteResult>;
  clearRecovery(): Promise<void>;
  addRecent(filePath: string, name: string): Promise<RecentProject[]>;
  removeRecent(filePath: string): Promise<RecentProject[]>;
  pickImages(): Promise<PickImagesResult>;
  savePng(dataUrl: string, suggestedName: string): Promise<SaveResult>;
  savePdf(base64: string, suggestedName: string): Promise<SaveResult>;
  setTitle(title: string): void;
  setDirty(dirty: boolean): void;
  onBeforeClose(callback: () => void): () => void;
  onMenuCommand(callback: (command: MenuCommand) => void): () => void;
  nativeEdit(command: NativeEditCommand): void;
  confirmClose(): void;
  cancelClose(): void;
}
