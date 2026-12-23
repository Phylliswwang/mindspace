import {
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  Position,
  type XYPosition,
} from '@xyflow/react';
import type { CanvasNode, EdgePath, LineStyle, MindEdge } from '../shared/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function nodeRect(node: CanvasNode): Rect {
  return { x: node.position.x, y: node.position.y, width: node.width, height: node.height };
}

export function getBounds(nodes: CanvasNode[]): Rect | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const r = nodeRect(n);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function expandRect(rect: Rect, padding: number): Rect {
  return {
    x: rect.x - padding,
    y: rect.y - padding,
    width: rect.width + padding * 2,
    height: rect.height + padding * 2,
  };
}

export function unionRects(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export type HandleSide = 'top' | 'right' | 'bottom' | 'left';

export function handleToPosition(side: string | null | undefined, fallback: Position): Position {
  switch (side) {
    case 'top':
      return Position.Top;
    case 'right':
      return Position.Right;
    case 'bottom':
      return Position.Bottom;
    case 'left':
      return Position.Left;
    default:
      return fallback;
  }
}

export interface HandlePoint {
  x: number;
  y: number;
  position: Position;
}

/** Computes the anchor point on a node for a given handle side. */
export function handlePoint(node: CanvasNode, side: string | null | undefined, fallback: Position): HandlePoint {
  const position = handleToPosition(side, fallback);
  const { x, y, width, height } = nodeRect(node);
  switch (position) {
    case Position.Top:
      return { x: x + width / 2, y, position };
    case Position.Right:
      return { x: x + width, y: y + height / 2, position };
    case Position.Bottom:
      return { x: x + width / 2, y: y + height, position };
    case Position.Left:
    default:
      return { x, y: y + height / 2, position: Position.Left };
  }
}

export interface EdgePathInput {
  sourceX: number;
  sourceY: number;
  sourcePosition: Position;
  targetX: number;
  targetY: number;
  targetPosition: Position;
  path: EdgePath;
}

export interface EdgePathResult {
  path: string;
  labelX: number;
  labelY: number;
}

/** Shared path computation used by live edges and by the static export stage. */
export function computeEdgePath(input: EdgePathInput): EdgePathResult {
  const base = {
    sourceX: input.sourceX,
    sourceY: input.sourceY,
    sourcePosition: input.sourcePosition,
    targetX: input.targetX,
    targetY: input.targetY,
    targetPosition: input.targetPosition,
  };
  if (input.path === 'straight') {
    const [path, labelX, labelY] = getStraightPath(base);
    return { path, labelX, labelY };
  }
  if (input.path === 'step') {
    const [path, labelX, labelY] = getSmoothStepPath({ ...base, borderRadius: 14, offset: 24 });
    return { path, labelX, labelY };
  }
  const [path, labelX, labelY] = getBezierPath({ ...base, curvature: 0.32 });
  return { path, labelX, labelY };
}

/** Computes live handle points for an edge from stored node geometry. */
export function edgePathForNodes(
  edge: Pick<MindEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>,
  sourceNode: CanvasNode,
  targetNode: CanvasNode,
  path: EdgePath,
): EdgePathResult {
  const s = handlePoint(sourceNode, edge.sourceHandle, Position.Bottom);
  const t = handlePoint(targetNode, edge.targetHandle, Position.Top);
  return computeEdgePath({
    sourceX: s.x,
    sourceY: s.y,
    sourcePosition: s.position,
    targetX: t.x,
    targetY: t.y,
    targetPosition: t.position,
    path,
  });
}

export function dashArrayFor(lineStyle: LineStyle, width: number): string | undefined {
  if (lineStyle === 'dashed') {
    return `${Math.max(6, width * 3.5)} ${Math.max(4, width * 2)}`;
  }
  if (lineStyle === 'dotted') {
    return `${Math.max(0.5, width * 0.35)} ${Math.max(4, width * 2.4)}`;
  }
  return undefined;
}

export function lineCapFor(lineStyle: LineStyle): 'round' | 'butt' {
  return lineStyle === 'dotted' ? 'round' : 'butt';
}

export function screenToFlow(
  clientX: number,
  clientY: number,
  containerRect: DOMRect,
  viewport: { x: number; y: number; zoom: number },
): XYPosition {
  return {
    x: (clientX - containerRect.left - viewport.x) / viewport.zoom,
    y: (clientY - containerRect.top - viewport.y) / viewport.zoom,
  };
}
