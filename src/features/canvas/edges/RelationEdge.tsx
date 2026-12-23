import { memo, useEffect, useRef, useState } from 'react';
import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';
import { DEFAULT_EDGE_STYLE, RELATION_MAP } from '../../../shared/constants';
import type { EdgeData, MindEdge } from '../../../shared/types';
import { withAlpha } from '../../../lib/color';
import { computeEdgePath, dashArrayFor, lineCapFor } from '../../../lib/geometry';
import { useDocStore } from '../../../store/documentStore';
import { useUiStore } from '../../../store/uiStore';

const FALLBACK_DATA: EdgeData = {
  relation: { type: 'association', name: '关联关系', showLabel: true },
  style: { ...DEFAULT_EDGE_STYLE },
};

export const RelationEdge = memo(function RelationEdge(props: EdgeProps<MindEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected } = props;
  const edgeData = props.data ?? FALLBACK_DATA;
  const { relation, style } = edgeData;

  const editing = useUiStore((s) => s.editingEdgeId === id);
  const setEditingEdge = useUiStore((s) => s.setEditingEdge);
  const patchEdge = useDocStore((s) => s.patchEdge);

  const [draft, setDraft] = useState(relation.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const finishingRef = useRef(false);

  useEffect(() => {
    if (editing) {
      finishingRef.current = false;
      setDraft(relation.name);
    }
  }, [editing, relation.name]);

  const { path, labelX, labelY } = computeEdgePath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    path: style.path,
  });

  const dash = dashArrayFor(style.lineStyle, style.width);
  const showStart = style.arrow === 'both';
  const showEnd = style.arrow === 'end' || style.arrow === 'both';
  const markerEndId = `ms-arrow-end-${id}`;
  const markerStartId = `ms-arrow-start-${id}`;
  const showLabel = relation.showLabel && (relation.name.trim().length > 0 || editing);

  const commit = () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    // The input is uncontrolled so that a relation rename made elsewhere cannot reset the
    // caret/selection while the user is typing; read the live value from the DOM node.
    const raw = inputRef.current ? inputRef.current.value : relation.name;
    const trimmed = raw.trim();
    const fallback = RELATION_MAP[relation.type]?.label ?? '关系';
    patchEdge(id, { relation: { name: trimmed || fallback } }, { label: '修改关系名称' });
    setEditingEdge(null);
  };

  const cancel = () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setEditingEdge(null);
  };

  return (
    <>
      {selected && (
        <path
          d={path}
          fill="none"
          stroke={style.color}
          strokeOpacity={0.16}
          strokeWidth={style.width + 10}
          strokeLinecap="round"
          strokeLinejoin="round"
          pointerEvents="none"
        />
      )}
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
      <BaseEdge
        id={id}
        path={path}
        markerEnd={showEnd ? `url(#${markerEndId})` : undefined}
        markerStart={showStart ? `url(#${markerStartId})` : undefined}
        interactionWidth={24}
        style={{
          stroke: style.color,
          strokeWidth: style.width,
          strokeDasharray: dash,
          strokeLinecap: lineCapFor(style.lineStyle),
          strokeLinejoin: 'round',
        }}
      />
      {showLabel && (
        <EdgeLabelRenderer>
          <div
            className={`edge-label nodrag nopan nowheel${selected ? ' is-selected' : ''}${editing ? ' is-editing' : ''}`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              background: style.labelBg,
              color: style.labelColor,
              borderColor: withAlpha(style.color, selected ? 0.75 : 0.3),
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              if (!editing) setEditingEdge(id);
            }}
            title={editing ? undefined : '双击修改关系名称'}
          >
            {editing ? (
              <input
                ref={inputRef}
                className="edge-label-input"
                autoFocus
                defaultValue={relation.name}
                size={Math.max(4, Math.min(24, draft.length + 1))}
                onChange={(event) => setDraft(event.target.value)}
                onFocus={(event) => event.currentTarget.select()}
                onBlur={commit}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commit();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    cancel();
                  }
                }}
                style={{ color: style.labelColor }}
              />
            ) : (
              <span className="edge-label-text">{relation.name}</span>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
