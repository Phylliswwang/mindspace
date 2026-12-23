import { useEffect } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { CanvasNode, MindEdge } from '../../shared/types';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';
import type { ProjectManager } from '../project/useProjectManager';
import { isNativeEditCommand, type MenuCommand } from '../../shared/ipc';
import { IS_MAC, MOD_KEY } from '../../lib/platform';
import { importImagesAt } from '../images/importImages';

const MAC_MENU_KEYS = new Set(['s', 'o', 'n', 'z', 'a', 'c', 'x', 'v', 'd', '=', '-', '0']);

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

/**
 * Global keyboard shortcuts. Attached once at the workspace level; every
 * handler reads the latest state from the stores so no stale closures occur.
 */
export function useGlobalShortcuts(manager: ProjectManager): void {
  const rf = useReactFlow<CanvasNode, MindEdge>();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const ui = useUiStore.getState();
      // Dialogs own their keyboard handling (Esc / Enter).
      if (ui.confirm || ui.exportDialog.open || ui.shortcutsOpen) return;

      const doc = useDocStore.getState();
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const editable = isEditableTarget(event.target);

      /* ---------------- Ctrl / Cmd combinations ---------------- */
      if (mod && !event.altKey) {
        // macOS routes these through the native application menu; skip a
        // duplicate keydown if one still arrives so commands run exactly once.
        if (IS_MAC && event.metaKey && !event.ctrlKey && MAC_MENU_KEYS.has(key)) return;
        // File operations are safe to trigger even while an input has focus.
        if (key === 's') {
          event.preventDefault();
          if (event.shiftKey) void manager.saveProjectAs();
          else void manager.saveProject();
          return;
        }
        if (key === 'o') {
          event.preventDefault();
          void manager.openProject();
          return;
        }
        if (key === 'n') {
          event.preventDefault();
          void manager.newProject();
          return;
        }
        // Everything below must not hijack native text editing.
        if (editable) return;

        if (key === 'z') {
          event.preventDefault();
          if (event.shiftKey) doc.redo();
          else doc.undo();
          return;
        }
        if (key === 'y') {
          event.preventDefault();
          doc.redo();
          return;
        }
        if (key === 'a') {
          event.preventDefault();
          doc.selectAll();
          return;
        }
        if (key === 'c') {
          event.preventDefault();
          doc.copySelection();
          return;
        }
        if (key === 'x') {
          event.preventDefault();
          doc.cutSelection();
          return;
        }
        if (key === 'v') {
          event.preventDefault();
          doc.pasteClipboard();
          return;
        }
        if (key === 'd') {
          event.preventDefault();
          doc.duplicateSelection();
          return;
        }
        if (key === '=' || key === '+' || event.code === 'NumpadAdd') {
          event.preventDefault();
          void rf.zoomIn({ duration: 150 });
          return;
        }
        if (key === '-' || key === '_' || event.code === 'NumpadSubtract') {
          event.preventDefault();
          void rf.zoomOut({ duration: 150 });
          return;
        }
        if (key === '0' || event.code === 'Numpad0') {
          event.preventDefault();
          void rf.fitView({ padding: 0.18, duration: 220 });
          return;
        }
        return;
      }

      /* ---------------- plain keys ---------------- */
      if (editable || event.altKey) return;

      if (event.key === 'Escape') {
        if (ui.editingNodeId || ui.editingEdgeId) {
          (document.activeElement as HTMLElement | null)?.blur?.();
          doc.endTx('编辑');
          ui.setEditingNode(null);
          ui.setEditingEdge(null);
          return;
        }
        if (ui.tool !== 'select') {
          ui.setTool('select');
          return;
        }
        const hasSelection = doc.nodes.some((n) => n.selected) || doc.edges.some((e) => e.selected);
        if (hasSelection) {
          doc.clearSelection();
          return;
        }
        if (ui.guides.length > 0) ui.setGuides([]);
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const hasSelection = doc.nodes.some((n) => n.selected) || doc.edges.some((e) => e.selected);
        if (hasSelection) {
          event.preventDefault();
          doc.removeSelected();
        }
        return;
      }

      if (event.repeat || event.shiftKey) return;

      switch (key) {
        case 'v':
          ui.setTool('select');
          break;
        case 'h':
          ui.setTool('pan');
          break;
        case 't':
          ui.setTool('text');
          break;
        case 'c':
          ui.setTool('connect');
          break;
        case 'i':
          event.preventDefault();
          void importImagesAt(null);
          break;
        case 'g': {
          const groupId = doc.groupSelection();
          if (groupId) {
            ui.notify('success', '已创建分组，拖动分组可整体移动成员');
            ui.setTool('select');
          } else {
            ui.notify('info', `请先选择要编组的节点（框选或按住 ${MOD_KEY} 多选）`);
          }
          break;
        }
        default:
          break;
      }
    };

    const onMenuCommand = (command: MenuCommand) => {
      const ui = useUiStore.getState();
      const doc = useDocStore.getState();
      const editable = isEditableTarget(document.activeElement);

      if (editable) {
        // Native text editing (including contentEditable card fields).
        if (isNativeEditCommand(command)) {
          window.mindspace.nativeEdit(command);
          return;
        }
        // Cmd+D only duplicates canvas nodes, never text.
        if (command === 'duplicate') return;
      }
      // Dialogs own their keyboard handling (Esc / Enter).
      if (ui.confirm || ui.exportDialog.open || ui.shortcutsOpen) return;

      switch (command) {
        case 'new':
          void manager.newProject();
          break;
        case 'open':
          void manager.openProject();
          break;
        case 'save':
          void manager.saveProject();
          break;
        case 'saveAs':
          void manager.saveProjectAs();
          break;
        case 'undo':
          doc.undo();
          break;
        case 'redo':
          doc.redo();
          break;
        case 'cut':
          doc.cutSelection();
          break;
        case 'copy':
          doc.copySelection();
          break;
        case 'paste':
          doc.pasteClipboard();
          break;
        case 'duplicate':
          doc.duplicateSelection();
          break;
        case 'delete':
          doc.removeSelected();
          break;
        case 'selectAll':
          doc.selectAll();
          break;
        case 'zoomIn':
          void rf.zoomIn({ duration: 150 });
          break;
        case 'zoomOut':
          void rf.zoomOut({ duration: 150 });
          break;
        case 'fitView':
          void rf.fitView({ padding: 0.18, duration: 220 });
          break;
        case 'exportPng':
          ui.openExport('png');
          break;
        case 'exportPdf':
          ui.openExport('pdf');
          break;
        case 'shortcuts':
          ui.setShortcutsOpen(true);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const offMenuCommand = window.mindspace.onMenuCommand(onMenuCommand);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      offMenuCommand();
    };
  }, [manager, rf]);
}
