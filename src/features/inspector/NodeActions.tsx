import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Trash2,
} from 'lucide-react';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';
import { modCombo } from '../../lib/platform';
import { Section } from './controls';

/** Layer ordering, duplicate and delete actions shared by all node inspectors. */
export function ArrangeActions() {
  const arrange = useDocStore((s) => s.arrangeSelection);
  const duplicate = useDocStore((s) => s.duplicateSelection);
  const remove = useDocStore((s) => s.removeSelected);
  const notify = useUiStore((s) => s.notify);

  return (
    <Section title="排列与图层">
      <div className="btn-grid-4">
        <button type="button" className="tool-btn" onClick={() => arrange('front')} title="置于顶层">
          <ArrowUpToLine size={16} />
          <span>置顶</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => arrange('forward')} title="上移一层">
          <ArrowUp size={16} />
          <span>上移</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => arrange('backward')} title="下移一层">
          <ArrowDown size={16} />
          <span>下移</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => arrange('back')} title="置于底层">
          <ArrowDownToLine size={16} />
          <span>置底</span>
        </button>
      </div>
      <div className="btn-row-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            const count = duplicate();
            if (count > 0) notify('success', `已复制 ${count} 个节点`);
          }}
        >
          <Copy size={14} /> 复制 ({modCombo('D')})
        </button>
        <button type="button" className="btn btn-danger-ghost" onClick={() => remove()}>
          <Trash2 size={14} /> 删除
        </button>
      </div>
    </Section>
  );
}
