import { Ungroup } from 'lucide-react';
import { LINE_COLOR_SWATCHES } from '../../shared/constants';
import type { GroupNode } from '../../shared/types';
import { withAlpha } from '../../lib/color';
import { useDocStore } from '../../store/documentStore';
import { ColorField, NumberInput, Section, SliderField } from './controls';
import { ArrangeActions } from './NodeActions';

function alphaOf(background: string): number {
  const m = /rgba\([^)]*,\s*([\d.]+)\s*\)/i.exec(background);
  return m ? Number(m[1]) : 0.07;
}

export function GroupInspector({ node }: { node: GroupNode }) {
  const patchGroupData = useDocStore((s) => s.patchGroupData);
  const setNodeRect = useDocStore((s) => s.setNodeRect);
  const ungroup = useDocStore((s) => s.ungroupSelection);
  const { data } = node;
  const alpha = alphaOf(data.background);

  return (
    <>
      <Section title="分组">
        <label className="stack-field">
          <span className="field-label">分组名称</span>
          <input
            type="text"
            className="text-input"
            value={data.label}
            placeholder="分组名称"
            onChange={(e) =>
              patchGroupData(node.id, { label: e.target.value }, { label: '修改分组名称', coalesce: `group-label-${node.id}` })
            }
          />
        </label>
        <ColorField
          label="分组颜色"
          value={data.color}
          swatches={LINE_COLOR_SWATCHES}
          onChange={(hex) =>
            patchGroupData(
              node.id,
              { color: hex, background: withAlpha(hex, alpha) },
              { label: '修改分组颜色', coalesce: `group-color-${node.id}` },
            )
          }
        />
        <SliderField
          label="背景浓度"
          value={Math.round(alpha * 100)}
          min={0}
          max={30}
          step={1}
          onChange={(value) =>
            patchGroupData(
              node.id,
              { background: withAlpha(data.color, value / 100) },
              { label: '修改分组背景', coalesce: `group-alpha-${node.id}` },
            )
          }
          format={(v) => `${v}%`}
        />
        <p className="field-hint">
          分组内有 {data.memberIds.length} 个成员节点。拖动分组空白区域或标签可整体移动成员；删除分组只会移除边框，不会删除成员。
        </p>
      </Section>

      <Section title="尺寸">
        <div className="field-grid-2">
          <NumberInput
            label="宽度"
            value={node.width}
            min={200}
            max={6000}
            suffix="px"
            onChange={(value) =>
              setNodeRect(node.id, { width: value }, { label: '调整分组大小', coalesce: `group-size-${node.id}-w` })
            }
          />
          <NumberInput
            label="高度"
            value={node.height}
            min={140}
            max={6000}
            suffix="px"
            onChange={(value) =>
              setNodeRect(node.id, { height: value }, { label: '调整分组大小', coalesce: `group-size-${node.id}-h` })
            }
          />
        </div>
      </Section>

      <Section title="分组操作">
        <button type="button" className="btn btn-secondary btn-block" onClick={() => ungroup()}>
          <Ungroup size={14} /> 解散分组（保留成员节点）
        </button>
      </Section>

      <ArrangeActions />
    </>
  );
}
