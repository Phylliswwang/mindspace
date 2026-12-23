import { useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Panel,
  ReactFlow,
  ViewportPortal,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type EdgeTypes,
  type IsValidConnection,
  type NodeChange,
  type NodeTypes,
  type Viewport,
} from '@xyflow/react';
import type { CanvasNode, GuideLine, MindEdge, ToolId } from '../../shared/types';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';
import { withAlpha } from '../../lib/color';
import { contrastText } from '../../lib/color';
import { getBounds } from '../../lib/geometry';
import { createTextNode } from '../../lib/project';
import { TextCardNode } from './nodes/TextCardNode';
import { ImageNode } from './nodes/ImageNode';
import { GroupNode } from './nodes/GroupNode';
import { RelationEdge } from './edges/RelationEdge';

const nodeTypes = { text: TextCardNode, image: ImageNode, group: GroupNode } as unknown as NodeTypes;
const edgeTypes = { relation: RelationEdge } as unknown as EdgeTypes;

const TOOL_HINTS: Record<ToolId, string> = {
  select: '拖动节点移动 · 拖动锚点连线 · 空白处拖动框选 · 空格 + 拖动平移 · 双击空白新建卡片',
  pan: '按住左键拖动平移画布 · 滚轮缩放',
  text: '单击空白处创建文本卡片',
  image: '插入本地图片',
  connect: '从任意节点的锚点拖到另一个节点建立关系',
  group: '选择节点后点击左侧分组按钮编组',
};

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;

export function CanvasView() {
  const nodes = useDocStore((s) => s.nodes);
  const edges = useDocStore((s) => s.edges);
  const canvas = useDocStore((s) => s.canvas);
  const viewport = useDocStore((s) => s.viewport);
  const loadSeq = useDocStore((s) => s.loadSeq);
  const tool = useUiStore((s) => s.tool);
  const spacePanning = useUiStore((s) => s.spacePanning);
  const guides = useUiStore((s) => s.guides);
  const rf = useReactFlow<CanvasNode, MindEdge>();

  /* ------------------------- store bridges ------------------------- */

  const onNodesChange = useCallback((changes: NodeChange<CanvasNode>[]) => {
    useDocStore.getState().applyNodeChanges(changes);
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChange<MindEdge>[]) => {
    useDocStore.getState().applyEdgeChanges(changes);
  }, []);

  const isValidConnection: IsValidConnection<MindEdge> = useCallback((connection) => {
    const { source, target, sourceHandle, targetHandle } = connection;
    if (!source || !target || source === target) return false;
    const state = useDocStore.getState();
    if (!state.nodes.some((n) => n.id === source) || !state.nodes.some((n) => n.id === target)) {
      return false;
    }
    const duplicate = state.edges.some(
      (e) =>
        e.source === source &&
        e.target === target &&
        (e.sourceHandle ?? null) === (sourceHandle ?? null) &&
        (e.targetHandle ?? null) === (targetHandle ?? null),
    );
    return !duplicate;
  }, []);

  const onConnect = useCallback((connection: Connection) => {
    const id = useDocStore.getState().createEdgeFromConnection(connection);
    const ui = useUiStore.getState();
    if (id) {
      if (ui.tool === 'connect') ui.setTool('select');
    } else {
      ui.notify('info', '这两个锚点之间已存在相同的连接');
    }
  }, []);

  const onReconnect = useCallback((oldEdge: MindEdge, connection: Connection) => {
    const ok = useDocStore.getState().reconnectEdge(oldEdge.id, connection);
    if (!ok) useUiStore.getState().notify('info', '无法连接到该位置：不能连接自身或已存在相同连线');
  }, []);

  const onReconnectStart = useCallback(() => {
    useDocStore.getState().beginTx();
  }, []);

  const onReconnectEnd = useCallback(() => {
    useDocStore.getState().endTx('修改连接线端点');
  }, []);

  /* ------------------------- drag & snapping ------------------------- */

  // Offset applied by node-to-node snapping during the current drag. React Flow resets dragged
  // nodes to their raw pointer position when the gesture ends (before onNodeDragStop runs), so
  // the offset has to be re-applied once on release to keep the snapped position.
  const lastSnapRef = useRef({ dx: 0, dy: 0 });

  const onNodeDragStart = useCallback(() => {
    lastSnapRef.current = { dx: 0, dy: 0 };
    const ui = useUiStore.getState();
    ui.setGuides([]);
    ui.setEditingEdge(null);
    useDocStore.getState().beginTx();
  }, []);

  const onNodeDrag = useCallback((_event: MouseEvent | TouchEvent, node: CanvasNode) => {
    const doc = useDocStore.getState();
    const ui = useUiStore.getState();
    const { canvas: settings } = doc;
    lastSnapRef.current = { dx: 0, dy: 0 };
    if (!settings.showGuides && !settings.snapToNodes) {
      if (ui.guides.length > 0) ui.setGuides([]);
      return;
    }
    if (node.type === 'group') {
      if (ui.guides.length > 0) ui.setGuides([]);
      return;
    }
    const moving = doc.nodes.filter((n) => n.selected && n.type !== 'group');
    if (moving.length === 0) return;
    const movingBounds = getBounds(moving);
    if (!movingBounds) return;
    const others = doc.nodes.filter((n) => !n.selected && n.type !== 'group');
    if (others.length === 0) {
      if (ui.guides.length > 0) ui.setGuides([]);
      return;
    }
    const threshold = 7 / (doc.viewport.zoom || 1);
    type Candidate = { diff: number; guidePos: number; other: CanvasNode };
    let bestV: Candidate | null = null;
    let bestH: Candidate | null = null;

    const movingX = [movingBounds.x, movingBounds.x + movingBounds.width / 2, movingBounds.x + movingBounds.width];
    const movingY = [movingBounds.y, movingBounds.y + movingBounds.height / 2, movingBounds.y + movingBounds.height];

    for (const other of others) {
      const ox = [other.position.x, other.position.x + other.width / 2, other.position.x + other.width];
      const oy = [other.position.y, other.position.y + other.height / 2, other.position.y + other.height];
      for (const mx of movingX) {
        for (const sx of ox) {
          const diff = sx - mx;
          if (Math.abs(diff) <= threshold && (!bestV || Math.abs(diff) < Math.abs(bestV.diff))) {
            bestV = { diff, guidePos: sx, other };
          }
        }
      }
      for (const my of movingY) {
        for (const sy of oy) {
          const diff = sy - my;
          if (Math.abs(diff) <= threshold && (!bestH || Math.abs(diff) < Math.abs(bestH.diff))) {
            bestH = { diff, guidePos: sy, other };
          }
        }
      }
    }

    const nextGuides: GuideLine[] = [];
    if (bestV) {
      const y1 = Math.min(movingBounds.y, bestV.other.position.y);
      const y2 = Math.max(movingBounds.y + movingBounds.height, bestV.other.position.y + bestV.other.height);
      nextGuides.push({ orientation: 'vertical', position: bestV.guidePos, start: y1 - 18, end: y2 + 18 });
    }
    if (bestH) {
      const x1 = Math.min(movingBounds.x, bestH.other.position.x);
      const x2 = Math.max(movingBounds.x + movingBounds.width, bestH.other.position.x + bestH.other.width);
      nextGuides.push({ orientation: 'horizontal', position: bestH.guidePos, start: x1 - 18, end: x2 + 18 });
    }
    ui.setGuides(settings.showGuides ? nextGuides : []);

    if (settings.snapToNodes) {
      const dx = bestV ? bestV.diff : 0;
      const dy = bestH ? bestH.diff : 0;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        lastSnapRef.current = { dx, dy };
        const changes: NodeChange<CanvasNode>[] = moving.map((n) => ({
          type: 'position',
          id: n.id,
          dragging: true,
          position: { x: n.position.x + dx, y: n.position.y + dy },
        }));
        doc.applyNodeChanges(changes);
      }
    }
  }, []);

  const onNodeDragStop = useCallback(() => {
    const doc = useDocStore.getState();
    const { dx, dy } = lastSnapRef.current;
    lastSnapRef.current = { dx: 0, dy: 0 };
    if (doc.canvas.snapToNodes && (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01)) {
      // React Flow has just written the unsnapped pointer position back into the document.
      const moving = doc.nodes.filter((n) => n.selected && n.type !== 'group');
      if (moving.length > 0) {
        useDocStore.getState().applyNodeChanges(
          moving.map((n) => ({
            type: 'position',
            id: n.id,
            dragging: false,
            position: { x: n.position.x + dx, y: n.position.y + dy },
          })),
        );
      }
    }
    useUiStore.getState().setGuides([]);
    useDocStore.getState().endTx('移动节点');
  }, []);

  /* ------------------------- pane / edge interactions ------------------------- */

  const createCardAt = useCallback(
    (clientX: number, clientY: number) => {
      const point = rf.screenToFlowPosition({ x: clientX, y: clientY });
      const node = createTextNode({ position: { x: point.x - 120, y: point.y - 56 } });
      const doc = useDocStore.getState();
      const ui = useUiStore.getState();
      doc.addNode(node);
      doc.beginTx();
      // setTool clears any active editing target, so switch tool before entering edit mode.
      ui.setTool('select');
      ui.setEditingNode(node.id);
      ui.setGuides([]);
    },
    [rf],
  );

  // React Flow reports pane clicks from `pointerup` while box-selection is active, so the native
  // `detail` counter is always 0 there. Track the previous pane action ourselves to detect double clicks.
  const lastPaneAction = useRef<{ time: number; x: number; y: number; created: boolean } | null>(null);

  const onPaneClick = useCallback(
    (event: ReactMouseEvent) => {
      const ui = useUiStore.getState();
      const doc = useDocStore.getState();
      const now = Date.now();
      const last = lastPaneAction.current;
      const isDouble =
        !!last && now - last.time < 450 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 6;

      if (isDouble) {
        if (last?.created) {
          // Second half of a double click in text tool: the first press already created a card.
          lastPaneAction.current = null;
          return;
        }
        if (ui.tool === 'select') {
          lastPaneAction.current = null;
          createCardAt(event.clientX, event.clientY);
          return;
        }
      }

      if (ui.tool === 'text') {
        createCardAt(event.clientX, event.clientY);
        lastPaneAction.current = { time: now, x: event.clientX, y: event.clientY, created: true };
        return;
      }

      lastPaneAction.current = { time: now, x: event.clientX, y: event.clientY, created: false };
      doc.clearSelection();
      ui.setEditingEdge(null);
    },
    [createCardAt],
  );

  // React Flow keeps a multi-selection intact when one of its nodes is clicked (so the whole
  // selection can be dragged). A plain click should still narrow the selection to that node.
  const onNodeClick = useCallback((event: ReactMouseEvent, node: CanvasNode) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    const doc = useDocStore.getState();
    const selectedCount = doc.nodes.filter((n) => n.selected).length + doc.edges.filter((e) => e.selected).length;
    if (node.selected && selectedCount > 1) doc.selectNodes([node.id]);
  }, []);

  const onEdgeDoubleClick = useCallback((_event: ReactMouseEvent, edge: MindEdge) => {
    const doc = useDocStore.getState();
    const ui = useUiStore.getState();
    if (!edge.data?.relation.showLabel) {
      doc.patchEdge(edge.id, { relation: { showLabel: true } }, { label: '显示关系名称' });
    }
    doc.selectEdge(edge.id);
    ui.setEditingEdge(edge.id);
  }, []);

  const onMoveEnd = useCallback((_event: MouseEvent | TouchEvent | null, next: Viewport) => {
    useDocStore.getState().setViewport({ x: next.x, y: next.y, zoom: next.zoom });
  }, []);

  const onSelectionDragStart = useCallback(() => {
    useDocStore.getState().beginTx();
  }, []);

  const onSelectionDragStop = useCallback(() => {
    useDocStore.getState().endTx('移动节点');
  }, []);

  /* ------------------------- space panning & stale editing ------------------------- */

  useEffect(() => {
    const isEditable = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el || !el.tagName) return false;
      return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      if (isEditable(event.target)) return;
      if (useUiStore.getState().confirm || useUiStore.getState().exportDialog.open) return;
      event.preventDefault();
      useUiStore.getState().setSpacePanning(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') useUiStore.getState().setSpacePanning(false);
    };
    const onBlur = () => useUiStore.getState().setSpacePanning(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // If the node/edge being edited disappears (undo, delete), leave edit mode.
  const editingNodeId = useUiStore((s) => s.editingNodeId);
  const editingEdgeId = useUiStore((s) => s.editingEdgeId);
  useEffect(() => {
    if (editingNodeId && !nodes.some((n) => n.id === editingNodeId)) {
      useUiStore.getState().setEditingNode(null);
    }
  }, [editingNodeId, nodes]);
  useEffect(() => {
    if (editingEdgeId && !edges.some((e) => e.id === editingEdgeId)) {
      useUiStore.getState().setEditingEdge(null);
    }
  }, [editingEdgeId, edges]);

  // Leaving the connect tool should not leave the canvas in a weird state.
  useEffect(() => {
    if (tool !== 'select') useUiStore.getState().setGuides([]);
  }, [tool]);

  /* ------------------------- derived rendering props ------------------------- */

  const darkBackground = contrastText(canvas.backgroundColor) === '#FFFFFF';
  const patternColor =
    canvas.background === 'solid'
      ? 'transparent'
      : darkBackground
        ? withAlpha('#FFFFFF', canvas.background === 'grid' ? 0.08 : 0.22)
        : withAlpha('#0F172A', canvas.background === 'grid' ? 0.06 : 0.2);

  const backgroundVariant = canvas.background === 'grid' ? BackgroundVariant.Lines : BackgroundVariant.Dots;

  const canDragNodes = tool === 'select' || tool === 'text';
  const canConnect = tool !== 'pan' && tool !== 'group';
  const interactive = tool !== 'pan';
  const selectionOnDrag = tool === 'select' && !spacePanning;
  const panOnDrag: boolean | number[] = tool === 'pan' || spacePanning ? true : [1, 2];

  return (
    <div className={`canvas-wrap tool-${tool}${spacePanning ? ' space-pan' : ''}`}>
      <ReactFlow<CanvasNode, MindEdge>
        key={`flow-${loadSeq}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onReconnect={onReconnect}
        onReconnectStart={onReconnectStart}
        onReconnectEnd={onReconnectEnd}
        isValidConnection={isValidConnection}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onSelectionDragStart={onSelectionDragStart}
        onSelectionDragStop={onSelectionDragStop}
        onPaneClick={onPaneClick}
        onNodeClick={onNodeClick}
        onEdgeDoubleClick={onEdgeDoubleClick}
        onMoveEnd={onMoveEnd}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={30}
        connectionLineStyle={{ stroke: '#6366F1', strokeWidth: 2 }}
        defaultViewport={viewport}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        zoomOnScroll
        zoomOnPinch
        zoomOnDoubleClick={false}
        panOnScroll={false}
        panOnDrag={panOnDrag}
        selectionOnDrag={selectionOnDrag}
        nodesDraggable={canDragNodes}
        nodesConnectable={canConnect}
        elementsSelectable={interactive}
        selectNodesOnDrag={canDragNodes}
        edgesReconnectable
        reconnectRadius={14}
        deleteKeyCode={null}
        multiSelectionKeyCode={['Meta', 'Control']}
        selectionKeyCode="Shift"
        snapToGrid={canvas.snapToGrid}
        snapGrid={[canvas.gridSize, canvas.gridSize]}
        nodeDragThreshold={1}
        elevateEdgesOnSelect
        className="canvas-flow"
      >
        <Background
          id="mindspace-bg"
          variant={backgroundVariant}
          gap={canvas.background === 'solid' ? 1000 : canvas.gridSize}
          size={canvas.background === 'dots' ? 1.6 : 1}
          lineWidth={1}
          color={patternColor}
          bgColor={canvas.backgroundColor}
        />
        <ViewportPortal>
          {guides.map((guide, index) =>
            guide.orientation === 'vertical' ? (
              <div
                key={`g-${index}-${guide.position}`}
                className="ms-guide ms-guide-v"
                style={{ left: guide.position, top: guide.start, height: Math.max(0, guide.end - guide.start) }}
              />
            ) : (
              <div
                key={`g-${index}-${guide.position}`}
                className="ms-guide ms-guide-h"
                style={{ top: guide.position, left: guide.start, width: Math.max(0, guide.end - guide.start) }}
              />
            ),
          )}
        </ViewportPortal>
        <Panel position="bottom-left" className="canvas-hint">
          <span className="canvas-hint-dot" />
          {TOOL_HINTS[tool]}
        </Panel>
      </ReactFlow>
    </div>
  );
}
