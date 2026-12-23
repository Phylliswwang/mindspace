import { memo } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { ImageNode as ImageNodeType } from '../../../shared/types';
import { useDocStore } from '../../../store/documentStore';
import { useUiStore } from '../../../store/uiStore';
import { ImageSurface } from './ImageSurface';
import { NodeHandles } from './NodeHandles';

export const ImageNode = memo(function ImageNode({ id, data, selected }: NodeProps<ImageNodeType>) {
  const tool = useUiStore((s) => s.tool);
  const beginTx = useDocStore((s) => s.beginTx);
  const endTx = useDocStore((s) => s.endTx);
  const setNodeRect = useDocStore((s) => s.setNodeRect);

  return (
    <>
      <div
        className="image-rotator"
        style={{ transform: data.rotation !== 0 ? `rotate(${data.rotation}deg)` : undefined }}
      >
        <ImageSurface data={data} />
      </div>
      <NodeHandles />
      <NodeResizer
        isVisible={Boolean(selected) && tool === 'select'}
        minWidth={48}
        minHeight={36}
        keepAspectRatio={data.keepAspectRatio}
        color="#6366F1"
        onResizeStart={() => beginTx()}
        onResize={(_event, params) =>
          setNodeRect(id, { x: params.x, y: params.y, width: params.width, height: params.height })
        }
        onResizeEnd={() => endTx('调整图片大小')}
      />
    </>
  );
});
