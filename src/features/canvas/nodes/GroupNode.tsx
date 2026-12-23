import { memo } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { GroupNode as GroupNodeType } from '../../../shared/types';
import { withAlpha } from '../../../lib/color';
import { useDocStore } from '../../../store/documentStore';
import { useUiStore } from '../../../store/uiStore';

export const GroupNode = memo(function GroupNode({ id, data, selected }: NodeProps<GroupNodeType>) {
  const tool = useUiStore((s) => s.tool);
  const beginTx = useDocStore((s) => s.beginTx);
  const endTx = useDocStore((s) => s.endTx);
  const setNodeRect = useDocStore((s) => s.setNodeRect);

  return (
    <div
      className={`group-frame${selected ? ' is-selected' : ''}`}
      style={{
        borderColor: withAlpha(data.color, selected ? 0.85 : 0.5),
        background: data.background,
      }}
    >
      <div
        className="group-label"
        style={{ color: data.color, borderColor: withAlpha(data.color, 0.28) }}
      >
        {data.label || '分组'}
      </div>
      <NodeResizer
        isVisible={Boolean(selected) && tool === 'select'}
        minWidth={200}
        minHeight={140}
        color={data.color}
        onResizeStart={() => beginTx()}
        onResize={(_event, params) =>
          setNodeRect(id, { x: params.x, y: params.y, width: params.width, height: params.height })
        }
        onResizeEnd={() => endTx('调整分组大小')}
      />
    </div>
  );
});
