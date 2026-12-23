import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';

export function Toast() {
  const toast = useUiStore((s) => s.toast);
  const dismiss = useUiStore((s) => s.dismissToast);
  if (!toast) return null;
  const Icon = toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? TriangleAlert : Info;
  return (
    <div className={`toast toast-${toast.kind}`} role="status" aria-live="polite" data-testid="toast">
      <span className="toast-icon">
        <Icon size={16} />
      </span>
      <span className="toast-message">{toast.message}</span>
      <button type="button" className="toast-close" onClick={() => dismiss(toast.id)} aria-label="关闭提示">
        <X size={14} />
      </button>
    </div>
  );
}
