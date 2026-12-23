import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC,
  isMenuCommand,
  isNativeEditCommand,
  type MenuCommand,
  type MindSpaceAPI,
} from '../src/shared/ipc';

const menuListeners = new Set<(command: MenuCommand) => void>();
const pendingMenuCommands: MenuCommand[] = [];

// Listen before the renderer has mounted so menu commands triggered while a
// window is loading (e.g. reopening from the Dock) are not lost.
ipcRenderer.on(IPC.menuCommand, (_event, command: unknown) => {
  if (!isMenuCommand(command)) return;
  if (menuListeners.size === 0) {
    if (pendingMenuCommands.length < 16) pendingMenuCommands.push(command);
    return;
  }
  for (const listener of menuListeners) listener(command);
});

const api: MindSpaceAPI = {
  getAppState: () => ipcRenderer.invoke(IPC.getAppState),
  openProjectDialog: () => ipcRenderer.invoke(IPC.openProjectDialog),
  openProjectPath: (filePath) => ipcRenderer.invoke(IPC.openProjectPath, filePath),
  saveProject: (filePath, content, suggestedName) =>
    ipcRenderer.invoke(IPC.saveProject, filePath, content, suggestedName),
  saveProjectAs: (content, suggestedName) => ipcRenderer.invoke(IPC.saveProjectAs, content, suggestedName),
  writeRecovery: (content, projectPath) => ipcRenderer.invoke(IPC.writeRecovery, content, projectPath),
  clearRecovery: () => ipcRenderer.invoke(IPC.clearRecovery),
  addRecent: (filePath, name) => ipcRenderer.invoke(IPC.addRecent, filePath, name),
  removeRecent: (filePath) => ipcRenderer.invoke(IPC.removeRecent, filePath),
  pickImages: () => ipcRenderer.invoke(IPC.pickImages),
  savePng: (dataUrl, suggestedName) => ipcRenderer.invoke(IPC.savePng, dataUrl, suggestedName),
  savePdf: (base64, suggestedName) => ipcRenderer.invoke(IPC.savePdf, base64, suggestedName),
  setTitle: (title) => ipcRenderer.send(IPC.setTitle, title),
  setDirty: (dirty) => ipcRenderer.send(IPC.setDirty, dirty),
  onBeforeClose: (callback) => {
    const listener = (): void => callback();
    ipcRenderer.on(IPC.beforeClose, listener);
    return () => ipcRenderer.removeListener(IPC.beforeClose, listener);
  },
  onMenuCommand: (callback) => {
    menuListeners.add(callback);
    if (pendingMenuCommands.length > 0) {
      for (const command of pendingMenuCommands.splice(0)) callback(command);
    }
    return () => {
      menuListeners.delete(callback);
    };
  },
  nativeEdit: (command) => {
    if (isNativeEditCommand(command)) ipcRenderer.send(IPC.nativeEdit, command);
  },
  confirmClose: () => ipcRenderer.send(IPC.confirmClose),
  cancelClose: () => ipcRenderer.send(IPC.cancelClose),
};

contextBridge.exposeInMainWorld('mindspace', api);
