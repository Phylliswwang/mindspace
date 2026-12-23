/// <reference types="vite/client" />
import type { MindSpaceAPI } from './shared/ipc';

declare global {
  interface Window {
    mindspace: MindSpaceAPI;
  }
}

export {};
