import { useEffect, useRef } from 'react';
import { HelpCircle, TriangleAlert } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';

/**
 * Modal used for unsaved-changes prompts. Supports a third "alternate" choice
 * such as "不保存" in addition to confirm / cancel.
 */
export function ConfirmDialog() {
  const confirm = useUiStore((s) => s.confirm);
  const answer = useUiStore((s) => s.answerConfirm);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!confirm) return;
    okRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        answer('cancel');
      } else if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        answer('confirm');
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [confirm, answer]);

  if (!confirm) return null;

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) answer('cancel');
      }}
    >
      <div
        className={`modal confirm-modal${confirm.danger ? ' is-danger' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        data-testid="confirm-dialog"
      >
        <div className="confirm-body">
          <div className="confirm-icon">{confirm.danger ? <TriangleAlert size={20} /> : <HelpCircle size={20} />}</div>
          <div className="confirm-text">
            <h2 id="confirm-title">{confirm.title}</h2>
            <p id="confirm-message">{confirm.message}</p>
          </div>
        </div>
        <div className="modal-foot confirm-foot">
          {confirm.alternateLabel && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => answer('alternate')}
              data-testid="confirm-alt"
            >
              {confirm.alternateLabel}
            </button>
          )}
          <span className="confirm-spacer" />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => answer('cancel')}
            data-testid="confirm-cancel"
          >
            {confirm.cancelLabel}
          </button>
          <button
            ref={okRef}
            type="button"
            className={`btn ${confirm.danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => answer('confirm')}
            data-testid="confirm-ok"
          >
            {confirm.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
