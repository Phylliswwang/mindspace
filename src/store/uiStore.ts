import { create } from 'zustand';
import type { GuideLine, ToolId } from '../shared/types';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  message: string;
}

export type ConfirmResult = 'confirm' | 'cancel' | 'alternate';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Optional third choice, e.g. "不保存". */
  alternateLabel?: string;
  danger?: boolean;
}

interface ConfirmState extends Required<Omit<ConfirmOptions, 'danger'>> {
  danger: boolean;
  resolve: (result: ConfirmResult) => void;
}

export type ExportFormat = 'png' | 'pdf';

export interface UiState {
  tool: ToolId;
  editingNodeId: string | null;
  editingEdgeId: string | null;
  guides: GuideLine[];
  exportDialog: { open: boolean; format: ExportFormat };
  confirm: ConfirmState | null;
  shortcutsOpen: boolean;
  toast: ToastMessage | null;
  spacePanning: boolean;
  hoverNodeId: string | null;

  setTool: (tool: ToolId) => void;
  setEditingNode: (id: string | null) => void;
  setEditingEdge: (id: string | null) => void;
  setGuides: (guides: GuideLine[]) => void;
  openExport: (format: ExportFormat) => void;
  closeExport: () => void;
  askConfirm: (options: ConfirmOptions) => Promise<ConfirmResult>;
  answerConfirm: (result: ConfirmResult) => void;
  notify: (kind: ToastKind, message: string) => void;
  dismissToast: (id?: number) => void;
  setShortcutsOpen: (open: boolean) => void;
  setSpacePanning: (panning: boolean) => void;
}

let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiState>()((set, get) => ({
  tool: 'select',
  editingNodeId: null,
  editingEdgeId: null,
  guides: [],
  exportDialog: { open: false, format: 'png' },
  confirm: null,
  shortcutsOpen: false,
  toast: null,
  spacePanning: false,
  hoverNodeId: null,

  setTool: (tool) => set({ tool, editingNodeId: null, editingEdgeId: null }),
  setEditingNode: (id) => set({ editingNodeId: id, editingEdgeId: null }),
  setEditingEdge: (id) => set({ editingEdgeId: id, editingNodeId: null }),
  setGuides: (guides) => set({ guides }),

  openExport: (format) => set({ exportDialog: { open: true, format } }),
  closeExport: () => set((s) => ({ exportDialog: { ...s.exportDialog, open: false } })),

  askConfirm: (options) =>
    new Promise<ConfirmResult>((resolve) => {
      set({
        confirm: {
          title: options.title,
          message: options.message,
          confirmLabel: options.confirmLabel ?? '确定',
          cancelLabel: options.cancelLabel ?? '取消',
          alternateLabel: options.alternateLabel ?? '',
          danger: options.danger ?? false,
          resolve,
        },
      });
    }),

  answerConfirm: (result) => {
    const pending = get().confirm;
    if (!pending) return;
    set({ confirm: null });
    pending.resolve(result);
  },

  notify: (kind, message) => {
    toastSeq += 1;
    const toast: ToastMessage = { id: toastSeq, kind, message };
    set({ toast });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(
      () => {
        if (get().toast?.id === toast.id) set({ toast: null });
      },
      kind === 'error' ? 5200 : 3000,
    );
  },

  dismissToast: (id) => {
    const current = get().toast;
    if (!current) return;
    if (id === undefined || current.id === id) set({ toast: null });
  },

  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  setSpacePanning: (panning) => set({ spacePanning: panning }),
}));
