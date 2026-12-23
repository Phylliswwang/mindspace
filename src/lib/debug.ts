import { useDocStore } from '../store/documentStore';
import { useUiStore } from '../store/uiStore';

/**
 * Small read-only hook for debugging and the automated E2E suite. The stores are
 * still mutated exclusively through their actions; this only exposes getState().
 */
export interface MindSpaceDebug {
  doc: () => ReturnType<typeof useDocStore.getState>;
  ui: () => ReturnType<typeof useUiStore.getState>;
}

declare global {
  interface Window {
    __mindspaceDebug?: MindSpaceDebug;
  }
}

export function installDebugHooks(): void {
  window.__mindspaceDebug = {
    doc: () => useDocStore.getState(),
    ui: () => useUiStore.getState(),
  };
}
