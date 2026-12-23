import {
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Copy,
  Group,
  StretchHorizontal,
  StretchVertical,
  Trash2,
  Ungroup,
} from 'lucide-react';
import { CARD_BACKGROUND_SWATCHES } from '../../shared/constants';
import type { CanvasNode, MindEdge } from '../../shared/types';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';
import { MOD_KEY, modCombo } from '../../lib/platform';
import { ColorField, Section } from './controls';

export function MultiInspector({ nodes, edges }: { nodes: CanvasNode[]; edges: MindEdge[] }) {
  const align = useDocStore((s) => s.alignSelection);
  const distribute = useDocStore((s) => s.distributeSelection);
  const groupSelection = useDocStore((s) => s.groupSelection);
  const ungroupSelection = useDocStore((s) => s.ungroupSelection);
  const arrange = useDocStore((s) => s.arrangeSelection);
  const duplicate = useDocStore((s) => s.duplicateSelection);
  const removeSelected = useDocStore((s) => s.removeSelected);
  const patchTextStyle = useDocStore((s) => s.patchTextStyle);
  const notify = useUiStore((s) => s.notify);

  const textNodes = nodes.filter((n) => n.type === 'text');
  const groupCount = nodes.filter((n) => n.type === 'group').length;
  const canAlign = nodes.length >= 2;
  const canDistribute = nodes.length >= 3;

  const applyBatchBackground = (hex: string) => {
    for (const node of textNodes) {
      patchTextStyle(node.id, { background: hex }, { label: '批量修改背景色', coalesce: 'batch-bg' });
    }
  };

  return (
    <>
      <Section title={`已选择 ${nodes.length} 个节点${edges.length ? `、${edges.length} 条连接线` : ''}`}>
        <div className="insp-note">
          按住 {MOD_KEY} 单击可增减选择；拖动任意一个选中的节点可同时移动全部选中节点。
        </div>
      </Section>

      {nodes.length > 0 && (
        <Section title="对齐与分布">
          <div className="field-label mb-6">对齐（以选中范围为准）</div>
          <div className="btn-grid-6">
            <button type="button" className="tool-btn" disabled={!canAlign} onClick={() => align('left')} title="左对齐">
              <AlignHorizontalJustifyStart size={16} />
            </button>
            <button type="button" className="tool-btn" disabled={!canAlign} onClick={() => align('centerX')} title="水平居中">
              <AlignHorizontalJustifyCenter size={16} />
            </button>
            <button type="button" className="tool-btn" disabled={!canAlign} onClick={() => align('right')} title="右对齐">
              <AlignHorizontalJustifyEnd size={16} />
            </button>
            <button type="button" className="tool-btn" disabled={!canAlign} onClick={() => align('top')} title="顶对齐">
              <AlignVerticalJustifyStart size={16} />
            </button>
            <button type="button" className="tool-btn" disabled={!canAlign} onClick={() => align('centerY')} title="垂直居中">
              <AlignVerticalJustifyCenter size={16} />
            </button>
            <button type="button" className="tool-btn" disabled={!canAlign} onClick={() => align('bottom')} title="底对齐">
              <AlignVerticalJustifyEnd size={16} />
            </button>
          </div>
          <div className="btn-row-2 mt-8">
            <button type="button" className="btn btn-secondary" disabled={!canDistribute} onClick={() => distribute('horizontal')} title="需要至少 3 个节点">
              <StretchHorizontal size={15} /> 水平等距
            </button>
            <button type="button" className="btn btn-secondary" disabled={!canDistribute} onClick={() => distribute('vertical')} title="需要至少 3 个节点">
              <StretchVertical size={15} /> 垂直等距
            </button>
          </div>
        </Section>
      )}

      {textNodes.length > 0 && (
        <Section title="批量外观">
          <ColorField
            label={`统一背景颜色（${textNodes.length} 张卡片）`}
            value={textNodes[0].type === 'text' ? textNodes[0].data.style.background : '#FFFFFF'}
            swatches={CARD_BACKGROUND_SWATCHES}
            onChange={applyBatchBackground}
          />
        </Section>
      )}

      {nodes.length > 0 && (
        <Section title="分组与图层">
          <div className="btn-row-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const id = groupSelection();
                if (id) notify('success', '已创建分组，拖动分组可整体移动成员');
              }}
            >
              <Group size={14} /> 创建分组
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={groupCount === 0}
              onClick={() => {
                ungroupSelection();
                notify('info', '已解散选中的分组');
              }}
            >
              <Ungroup size={14} /> 解散分组
            </button>
          </div>
          <div className="btn-grid-4 mt-8">
            <button type="button" className="tool-btn" onClick={() => arrange('front')} title="置于顶层">
              <span>置顶</span>
            </button>
            <button type="button" className="tool-btn" onClick={() => arrange('forward')} title="上移一层">
              <span>上移</span>
            </button>
            <button type="button" className="tool-btn" onClick={() => arrange('backward')} title="下移一层">
              <span>下移</span>
            </button>
            <button type="button" className="tool-btn" onClick={() => arrange('back')} title="置于底层">
              <span>置底</span>
            </button>
          </div>
        </Section>
      )}

      <Section title="操作">
        <div className="btn-row-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              const count = duplicate();
              if (count > 0) notify('success', `已复制 ${count} 个节点（保留内部连线）`);
            }}
          >
            <Copy size={14} /> 复制 ({modCombo('D')})
          </button>
          <button type="button" className="btn btn-danger-ghost" onClick={() => removeSelected()}>
            <Trash2 size={14} /> 删除选中
          </button>
        </div>
      </Section>
    </>
  );
}
