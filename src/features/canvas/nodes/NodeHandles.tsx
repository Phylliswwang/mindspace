import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';

const SIDES: { id: 'top' | 'right' | 'bottom' | 'left'; position: Position }[] = [
  { id: 'top', position: Position.Top },
  { id: 'right', position: Position.Right },
  { id: 'bottom', position: Position.Bottom },
  { id: 'left', position: Position.Left },
];

/**
 * Four connection anchors per node. Combined with ConnectionMode.Loose any
 * anchor can be dragged onto any other anchor (in either direction).
 */
export const NodeHandles = memo(function NodeHandles() {
  return (
    <>
      {SIDES.map((side) => (
        <Handle
          key={side.id}
          id={side.id}
          type="source"
          position={side.position}
          className="ms-handle"
          isConnectable
        />
      ))}
    </>
  );
});
