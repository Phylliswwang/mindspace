import { forwardRef, type CSSProperties } from 'react';
import type { CanvasNode, MindEdge } from '../../shared/types';
import { withAlpha } from '../../lib/color';
import {
  computeEdgePath,
  dashArrayFor,
  handlePoint,
  lineCapFor,
  type Rect,
} from '../../lib/geometry';
import { Position } from '@xyflow/react';
import { TextCardSurface } from '../canvas/nodes/CardSurface';
import { ImageSurface } from '../canvas/nodes/ImageSurface';

export interface ExportStageProps {
  nodes: CanvasNode[];
  edges: MindEdge[];
  /** Flow-coordinate bounds of the exported region (already padded). */
  bounds: Rect;
  /** Background color, or 'transparent'. */
  background: string;
}

/**
 * Static, off-screen replica of the canvas used for PNG / PDF export.
 * It deliberately does not depend on React Flow's viewport transform, so
 * exports can never be clipped by the on-screen viewport and always include
 * every node, edge and label.
 */
export const ExportStage = forwardRef<HTMLDivElement, ExportStageProps>(function ExportStage(
  { nodes, edges, bounds, background },
  ref,
) {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const sorted = [...nodes].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  const groups = sorted.filter((n) => n.type === 'group');
  const regular = sorted.filter((n) => n.type !== 'group');

  const edgeVisuals = edges
    .map((edge) => {
      const source = nodeById.get(edge.source);
      const target = nodeById.get(edge.target);
      if (!source || !target) return null;
      const s = handlePoint(source, edge.sourceHandle, Position.Bottom);
      const t = handlePoint(target, edge.targetHandle, Position.Top);
      const geo = computeEdgePath({
        sourceX: s.x,
        sourceY: s.y,
        sourcePosition: s.position,
        targetX: t.x,
        targetY: t.y,
        targetPosition: t.position,
        path: edge.data.style.path,
      });
      return { edge, geo };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const stageStyle: CSSProperties = {
    width: bounds.width,
    height: bounds.height,
    background: background === 'transparent' ? 'transparent' : background,
  };

  return (
    <div ref={ref} className="export-stage" style={stageStyle}>
      {/* 1. group frames (always at the bottom) */}
      {groups.map((node) => {
        if (node.type !== 'group') return null;
        return (
          <div
            key={node.id}
            className="export-node"
            style={{
              left: node.position.x - bounds.x,
              top: node.position.y - bounds.y,
              width: node.width,
              height: node.height,
              zIndex: 1,
            }}
          >
            <div
              className="group-frame"
              style={{
                borderColor: withAlpha(node.data.color, 0.5),
                background: node.data.background,
              }}
            >
              <div
                className="group-label"
                style={{ color: node.data.color, borderColor: withAlpha(node.data.color, 0.28) }}
              >
                {node.data.label || '分组'}
              </div>
            </div>
          </div>
        );
      })}

      {/* 2. edges */}
      <svg
        className="export-edges"
        width={bounds.width}
        height={bounds.height}
        viewBox={`0 0 ${bounds.width} ${bounds.height}`}
        style={{ position: 'absolute', left: 0, top: 0, zIndex: 2, overflow: 'visible' }}
      >
        <g transform={`translate(${-bounds.x}, ${-bounds.y})`}>
          {edgeVisuals.map(({ edge, geo }) => {
            const { style } = edge.data;
            const markerEndId = `export-arrow-end-${edge.id}`;
            const markerStartId = `export-arrow-start-${edge.id}`;
            const showStart = style.arrow === 'both';
            const showEnd = style.arrow === 'end' || style.arrow === 'both';
            return (
              <g key={edge.id}>
                <defs>
                  {showEnd && (
                    <marker
                      id={markerEndId}
                      viewBox="0 0 10 10"
                      markerWidth="10"
                      markerHeight="10"
                      refX="9.2"
                      refY="5"
                      orient="auto"
                      markerUnits="userSpaceOnUse"
                    >
                      <path d="M 0 0.6 L 10 5 L 0 9.4 z" fill={style.color} />
                    </marker>
                  )}
                  {showStart && (
                    <marker
                      id={markerStartId}
                      viewBox="0 0 10 10"
                      markerWidth="10"
                      markerHeight="10"
                      refX="0.8"
                      refY="5"
                      orient="auto"
                      markerUnits="userSpaceOnUse"
                    >
                      <path d="M 10 0.6 L 0 5 L 10 9.4 z" fill={style.color} />
                    </marker>
                  )}
                </defs>
                <path
                  d={geo.path}
                  fill="none"
                  stroke={style.color}
                  strokeWidth={style.width}
                  strokeDasharray={dashArrayFor(style.lineStyle, style.width)}
                  strokeLinecap={lineCapFor(style.lineStyle)}
                  strokeLinejoin="round"
                  markerEnd={showEnd ? `url(#${markerEndId})` : undefined}
                  markerStart={showStart ? `url(#${markerStartId})` : undefined}
                />
              </g>
            );
          })}
        </g>
      </svg>

      {/* 3. text & image nodes */}
      {regular.map((node) => (
        <div
          key={node.id}
          className="export-node"
          style={{
            left: node.position.x - bounds.x,
            top: node.position.y - bounds.y,
            width: node.width,
            height: node.height,
            zIndex: 3 + Math.round(node.zIndex ?? 1),
          }}
        >
          {node.type === 'text' && <TextCardSurface data={node.data} />}
          {node.type === 'image' && (
            <div
              className="image-rotator"
              style={{ transform: node.data.rotation !== 0 ? `rotate(${node.data.rotation}deg)` : undefined }}
            >
              <ImageSurface data={node.data} />
            </div>
          )}
        </div>
      ))}

      {/* 4. edge labels on top */}
      {edgeVisuals.map(({ edge, geo }) => {
        const { relation, style } = edge.data;
        if (!relation.showLabel || relation.name.trim().length === 0) return null;
        return (
          <div
            key={`label-${edge.id}`}
            className="edge-label export-edge-label"
            style={{
              left: geo.labelX - bounds.x,
              top: geo.labelY - bounds.y,
              background: style.labelBg,
              color: style.labelColor,
              borderColor: withAlpha(style.color, 0.3),
              zIndex: 100000,
            }}
          >
            <span className="edge-label-text">{relation.name}</span>
          </div>
        );
      })}
    </div>
  );
});
