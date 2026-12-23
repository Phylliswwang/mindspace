import { ReactFlowProvider } from '@xyflow/react';
import { TopBar } from './features/toolbar/TopBar';
import { LeftToolbar } from './features/toolbar/LeftToolbar';
import { CanvasView } from './features/canvas/CanvasView';
import { Inspector } from './features/inspector/Inspector';
import { ExportDialog } from './features/export/ExportDialog';
import { ConfirmDialog } from './features/dialogs/ConfirmDialog';
import { ShortcutsDialog } from './features/dialogs/ShortcutsDialog';
import { Toast } from './features/dialogs/Toast';
import { useProjectManager } from './features/project/useProjectManager';
import { useGlobalShortcuts } from './features/shortcuts/useGlobalShortcuts';

function Workspace() {
  const manager = useProjectManager();
  useGlobalShortcuts(manager);

  return (
    <div className="app-shell">
      <TopBar manager={manager} />
      <div className="workspace">
        <LeftToolbar />
        <CanvasView />
        <Inspector />
      </div>
      <ExportDialog />
      <ConfirmDialog />
      <ShortcutsDialog />
      <Toast />
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Workspace />
    </ReactFlowProvider>
  );
}
