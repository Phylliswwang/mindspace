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
} as const;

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
  confirmClose(): void;
  cancelClose(): void;
}
