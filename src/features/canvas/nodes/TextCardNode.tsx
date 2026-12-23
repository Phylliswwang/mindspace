import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { TextNode, TextNodeData } from '../../../shared/types';
import { useDocStore } from '../../../store/documentStore';
import { useUiStore } from '../../../store/uiStore';
import { TextCardSurface, textStyleToCss } from './CardSurface';
import { NodeHandles } from './NodeHandles';

interface CardEditorProps {
  id: string;
  data: TextNodeData;
  onFinish: () => void;
}

const CardEditor = memo(function CardEditor({ id, data, onFinish }: CardEditorProps) {
  const patchTextNode = useDocStore((s) => s.patchTextNode);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const el = data.title.length === 0 ? titleRef.current : bodyRef.current ?? titleRef.current;
    if (el) {
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
    }
    // Only on mount: focus the most relevant field once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(24, el.scrollHeight)}px`;
  }, [data.title]);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish();
  };

  const sharedStyle: CSSProperties = {
    color: data.style.color,
    fontSize: data.style.fontSize,
    textAlign: data.style.align,
    fontStyle: data.style.italic ? 'italic' : 'normal',
  };

  return (
    <div
      className="card-editor"
      style={sharedStyle}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (!e.currentTarget.contains(next)) finish();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <textarea
        ref={titleRef}
        className="card-editor-title nodrag nopan nowheel"
        value={data.title}
        placeholder="标题"
        rows={1}
        spellCheck={false}
        style={{ fontWeight: data.style.bold ? 800 : 700 }}
        onChange={(e) => patchTextNode(id, { title: e.target.value })}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
            e.preventDefault();
            finish();
          }
        }}
      />
      <textarea
        ref={bodyRef}
        className="card-editor-body nodrag nopan nowheel"
        value={data.body}
        placeholder="正文内容…"
        spellCheck={false}
        style={{ fontWeight: data.style.bold ? 700 : 400 }}
        onChange={(e) => patchTextNode(id, { body: e.target.value })}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
            e.preventDefault();
            finish();
          }
        }}
      />
    </div>
  );
});

export const TextCardNode = memo(function TextCardNode({ id, data, selected }: NodeProps<TextNode>) {
  const editing = useUiStore((s) => s.editingNodeId === id);
  const tool = useUiStore((s) => s.tool);
  const setEditingNode = useUiStore((s) => s.setEditingNode);
  const beginTx = useDocStore((s) => s.beginTx);
  const endTx = useDocStore((s) => s.endTx);
  const setNodeRect = useDocStore((s) => s.setNodeRect);

  const startEdit = () => {
    if (editing) return;
    beginTx();
    setEditingNode(id);
  };

  const finishEdit = () => {
    endTx('编辑文字');
    setEditingNode(null);
  };

  // When not editing, the inner TextCardSurface paints background/border/shadow.
  // While editing, the wrapper itself must carry the full card look.
  const wrapperStyle: CSSProperties = editing
    ? textStyleToCss(data.style)
    : { borderRadius: data.style.borderRadius };

  return (
    <div
      className={`ms-card${selected ? ' is-selected' : ''}${editing ? ' is-editing' : ''}`}
      style={wrapperStyle}
      onDoubleClick={(e) => {
        e.stopPropagation();
        startEdit();
      }}
    >
      {editing ? (
        <CardEditor id={id} data={data} onFinish={finishEdit} />
      ) : (
        <TextCardSurface data={data} showPlaceholder />
      )}
      <NodeHandles />
      <NodeResizer
        isVisible={Boolean(selected) && !editing && tool === 'select'}
        minWidth={120}
        minHeight={64}
        color="#6366F1"
        onResizeStart={() => beginTx()}
        onResize={(_event, params) =>
          setNodeRect(id, { x: params.x, y: params.y, width: params.width, height: params.height })
        }
        onResizeEnd={() => endTx('调整卡片大小')}
      />
    </div>
  );
});
