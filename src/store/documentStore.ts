import { create } from 'zustand';
import { produce, setAutoFreeze, type Draft } from 'immer';
import {
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import {
  CARD_TYPE_MAP,
  DEFAULT_CANVAS_SETTINGS,
  HISTORY_LIMIT,
  MIN_GROUP_HEIGHT,
  MIN_GROUP_WIDTH,
  MIN_NODE_HEIGHT,
  MIN_NODE_WIDTH,
} from '../shared/constants';
import type {
  CanvasNode,
  CanvasSettings,
  CardType,
  DocumentSnapshot,
  EdgeStyle,
  GroupNodeData,
  ImageNodeData,
  ImageStyle,
  MindEdge,
  ProjectFile,
  RelationInfo,
  SaveStatus,
  TextNodeData,
  TextStyle,
  ViewportState,
} from '../shared/types';
import { newId } from '../lib/id';
import {
  cleanEdge,
  cleanNode,
  createEmptyProject,
  createGroupNode,
  createMindEdge,
  nextZIndex,
  normalizeNodeOrder,
  snapshotOf,
} from '../lib/project';
import { getBounds, unionRects } from '../lib/geometry';

setAutoFreeze(false);

export interface HistoryEntry {
  label: string;
  snapshot: DocumentSnapshot;
}

export interface MutateOptions {
  label?: string;
  /** Changes with the same coalesce key within a short window share one undo step. */
  coalesce?: string;
  history?: boolean;
}

interface TxState {
  snapshot: DocumentSnapshot;
  rev: number;
}

export interface DocumentState {
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  filePath: string | null;
  nodes: CanvasNode[];
  edges: MindEdge[];
  canvas: CanvasSettings;
  viewport: ViewportState;
  dirty: boolean;
  saveStatus: SaveStatus;
  saveError: string | null;
  lastSavedAt: number | null;
  savingRev: number | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  tx: TxState | null;
  rev: number;
  lastCoalesce: { key: string; at: number } | null;
  loadSeq: number;

  newProject: (name?: string) => void;
  loadProject: (project: ProjectFile, filePath: string | null, options?: { dirty?: boolean }) => void;
  setName: (name: string) => void;
  setFilePath: (filePath: string | null) => void;

  addNode: (node: CanvasNode, options?: { select?: boolean; label?: string }) => void;
  addNodes: (nodes: CanvasNode[], label?: string) => void;
  addEdge: (edge: MindEdge) => void;
  createEdgeFromConnection: (connection: Connection) => string | null;
  reconnectEdge: (edgeId: string, connection: Connection) => boolean;
  removeElements: (nodeIds: string[], edgeIds: string[], label?: string) => void;
  removeSelected: () => void;

  patchTextNode: (id: string, patch: Partial<Pick<TextNodeData, 'title' | 'body' | 'cardType'>>, options?: MutateOptions) => void;
  patchTextStyle: (id: string, patch: Partial<TextStyle>, options?: MutateOptions) => void;
  applyCardType: (id: string, cardType: CardType) => void;
  patchImageNode: (
    id: string,
    patch: Partial<Pick<ImageNodeData, 'name' | 'rotation' | 'keepAspectRatio' | 'dataUrl' | 'mime' | 'naturalWidth' | 'naturalHeight' | 'assetId'>>,
    options?: MutateOptions,
  ) => void;
  patchImageStyle: (id: string, patch: Partial<ImageStyle>, options?: MutateOptions) => void;
  patchGroupData: (id: string, patch: Partial<GroupNodeData>, options?: MutateOptions) => void;
  patchEdge: (id: string, patch: { relation?: Partial<RelationInfo>; style?: Partial<EdgeStyle> }, options?: MutateOptions) => void;
  setNodeRect: (
    id: string,
    rect: Partial<{ x: number; y: number; width: number; height: number }>,
    options?: MutateOptions,
  ) => void;

  setCanvas: (patch: Partial<CanvasSettings>, options?: MutateOptions) => void;
  setViewport: (viewport: ViewportState) => void;

  applyNodeChanges: (changes: NodeChange<CanvasNode>[]) => void;
  applyEdgeChanges: (changes: EdgeChange<MindEdge>[]) => void;

  beginTx: () => void;
  endTx: (label?: string) => void;
  undo: () => void;
  redo: () => void;

  selectAll: () => void;
  clearSelection: () => void;
  selectNodes: (ids: string[], additive?: boolean) => void;
  selectEdge: (id: string | null) => void;

  arrangeSelection: (mode: 'front' | 'back' | 'forward' | 'backward') => void;
  alignSelection: (mode: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom') => void;
  distributeSelection: (axis: 'horizontal' | 'vertical') => void;
  groupSelection: () => string | null;
  ungroupSelection: () => void;

  copySelection: () => number;
  cutSelection: () => number;
  pasteClipboard: () => number;
  duplicateSelection: () => number;

  markSaving: () => void;
  markSaved: (filePath?: string) => void;
  markSaveError: (message: string) => void;
  markDirty: () => void;
}

interface ClipboardData {
  nodes: CanvasNode[];
  edges: MindEdge[];
}

let clipboard: ClipboardData | null = null;
let pasteCounter = 0;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function minSizeFor(node: CanvasNode): { width: number; height: number } {
  if (node.type === 'group') return { width: MIN_GROUP_WIDTH, height: MIN_GROUP_HEIGHT };
  if (node.type === 'image') return { width: 48, height: 36 };
  return { width: MIN_NODE_WIDTH, height: MIN_NODE_HEIGHT };
}

function baseState(loadSeq: number) {
  return {
    filePath: null as string | null,
    dirty: false,
    saveStatus: 'saved' as SaveStatus,
    saveError: null as string | null,
    lastSavedAt: null as number | null,
    savingRev: null as number | null,
    past: [] as HistoryEntry[],
    future: [] as HistoryEntry[],
    tx: null as TxState | null,
    rev: 0,
    lastCoalesce: null as { key: string; at: number } | null,
    loadSeq,
  };
}

export const useDocStore = create<DocumentState>()((set, get) => {
  const mutate = (recipe: (draft: Draft<DocumentState>) => void, options: MutateOptions = {}): void => {
    const { history = true, label = '编辑', coalesce } = options;
    const prev = get();
    let before: DocumentSnapshot | null = null;
    if (history && !prev.tx) {
      const now = Date.now();
      const coalesced =
        !!coalesce && !!prev.lastCoalesce && prev.lastCoalesce.key === coalesce && now - prev.lastCoalesce.at < 1000;
      if (!coalesced) before = snapshotOf(prev);
    }
    set(
      produce(prev, (draft) => {
        recipe(draft);
        draft.rev = prev.rev + 1;
        if (history) {
          draft.dirty = true;
          draft.updatedAt = new Date().toISOString();
          if (draft.saveStatus !== 'saving') draft.saveStatus = 'dirty';
          if (before) {
            draft.past.push({ label, snapshot: before });
            if (draft.past.length > HISTORY_LIMIT) draft.past.splice(0, draft.past.length - HISTORY_LIMIT);
            draft.future = [];
            draft.lastCoalesce = coalesce ? { key: coalesce, at: Date.now() } : null;
          } else if (coalesce) {
            draft.lastCoalesce = { key: coalesce, at: Date.now() };
          }
        }
      }),
    );
  };

  const applySnapshot = (draft: Draft<DocumentState>, snapshot: DocumentSnapshot, keepSelected?: string[]): void => {
    draft.nodes = snapshot.nodes.map(cleanNode);
    draft.edges = snapshot.edges.map(cleanEdge);
    draft.canvas = { ...snapshot.canvas };
    // Selection is UI state and is not part of history snapshots; keep nodes selected across
    // undo/redo as long as they still exist in the restored document.
    if (keepSelected && keepSelected.length > 0) {
      const keep = new Set(keepSelected);
      for (const n of draft.nodes) if (keep.has(n.id)) n.selected = true;
    }
  };

  const selectedIdsOf = (state: DocumentState): string[] =>
    state.nodes.filter((n) => n.selected).map((n) => n.id);

  const collectForClipboard = (state: DocumentState): ClipboardData | null => {
    const selected = state.nodes.filter((n) => n.selected);
    if (selected.length === 0) return null;
    const ids = new Set(selected.map((n) => n.id));
    // Copying a group frame also copies its members.
    for (const n of selected) {
      if (n.type === 'group') {
        for (const memberId of n.data.memberIds) {
          if (!ids.has(memberId)) {
            const member = state.nodes.find((x) => x.id === memberId);
            if (member) {
              selected.push(member);
              ids.add(memberId);
            }
          }
        }
      }
    }
    const nodes = selected.map((n) => cleanNode(n));
    for (const n of nodes) {
      if (n.type === 'group') n.data.memberIds = n.data.memberIds.filter((m) => ids.has(m));
    }
    const edges = state.edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => cleanEdge(e));
    return { nodes, edges };
  };

  const insertClipboard = (data: ClipboardData, offset: number, label: string): number => {
    if (data.nodes.length === 0) return 0;
    const state = get();
    const idMap = new Map<string, string>();
    for (const n of data.nodes) idMap.set(n.id, newId(n.type));
    const baseZ = nextZIndex(state.nodes);
    const ordered = normalizeNodeOrder(data.nodes.map(cleanNode));
    const newNodes: CanvasNode[] = ordered.map((n, i) => {
      const copy = cleanNode(n);
      copy.id = idMap.get(n.id) ?? newId(n.type);
      copy.position = { x: Math.round(n.position.x + offset), y: Math.round(n.position.y + offset) };
      copy.zIndex = baseZ + i;
      copy.selected = true;
      if (copy.type === 'group') {
        copy.data.memberIds = copy.data.memberIds
          .map((m) => idMap.get(m))
          .filter((m): m is string => Boolean(m));
      }
      return copy;
    });
    const newEdges: MindEdge[] = [];
    for (const e of data.edges) {
      const source = idMap.get(e.source);
      const target = idMap.get(e.target);
      if (!source || !target) continue;
      const copy = cleanEdge(e);
      copy.id = newId('rel');
      copy.source = source;
      copy.target = target;
      copy.selected = false;
      newEdges.push(copy);
    }
    mutate(
      (d) => {
        for (const n of d.nodes) n.selected = false;
        for (const e of d.edges) e.selected = false;
        d.nodes.push(...newNodes);
        d.edges.push(...newEdges);
      },
      { label },
    );
    return newNodes.length;
  };

  const initialProject = createEmptyProject();

  return {
    projectId: initialProject.meta.id,
    name: initialProject.meta.name,
    createdAt: initialProject.meta.createdAt,
    updatedAt: initialProject.meta.updatedAt,
    nodes: [],
    edges: [],
    canvas: { ...DEFAULT_CANVAS_SETTINGS },
    viewport: { ...initialProject.viewport },
    ...baseState(0),

    newProject: (name = '未命名项目') => {
      const project = createEmptyProject(name);
      set({
        projectId: project.meta.id,
        name: project.meta.name,
        createdAt: project.meta.createdAt,
        updatedAt: project.meta.updatedAt,
        nodes: [],
        edges: [],
        canvas: { ...project.canvas },
        viewport: { ...project.viewport },
        ...baseState(get().loadSeq + 1),
      });
    },

    loadProject: (project, filePath, options) => {
      const dirty = options?.dirty ?? false;
      set({
        projectId: project.meta.id,
        name: project.meta.name,
        createdAt: project.meta.createdAt,
        updatedAt: project.meta.updatedAt,
        nodes: project.nodes.map(cleanNode),
        edges: project.edges.map(cleanEdge),
        canvas: { ...project.canvas },
        viewport: { ...project.viewport },
        ...baseState(get().loadSeq + 1),
        filePath,
        dirty,
        saveStatus: dirty ? 'dirty' : 'saved',
      });
    },

    setName: (name) => {
      const trimmed = name.trim() || '未命名项目';
      const prev = get();
      if (prev.name === trimmed) return;
      set(
        produce(prev, (d) => {
          d.name = trimmed;
          d.updatedAt = new Date().toISOString();
          d.dirty = true;
          if (d.saveStatus !== 'saving') d.saveStatus = 'dirty';
          d.rev += 1;
        }),
      );
    },

    setFilePath: (filePath) => {
      set(produce(get(), (d) => {
        d.filePath = filePath;
      }));
    },

    addNode: (node, options) => {
      const select = options?.select !== false;
      const state = get();
      const copy = cleanNode(node);
      copy.zIndex = node.zIndex ?? nextZIndex(state.nodes);
      copy.selected = select;
      mutate(
        (d) => {
          if (select) {
            for (const n of d.nodes) n.selected = false;
            for (const e of d.edges) e.selected = false;
          }
          d.nodes.push(copy);
        },
        { label: options?.label ?? '新建节点' },
      );
    },

    addNodes: (nodes, label = '新建节点') => {
      if (nodes.length === 0) return;
      const state = get();
      let z = nextZIndex(state.nodes);
      const copies = nodes.map((n) => {
        const c = cleanNode(n);
        c.zIndex = z++;
        c.selected = true;
        return c;
      });
      mutate(
        (d) => {
          for (const n of d.nodes) n.selected = false;
          for (const e of d.edges) e.selected = false;
          d.nodes.push(...copies);
        },
        { label },
      );
    },

    addEdge: (edge) => {
      mutate(
        (d) => {
          for (const n of d.nodes) n.selected = false;
          for (const e of d.edges) e.selected = false;
          const copy = cleanEdge(edge);
          copy.selected = true;
          d.edges.push(copy);
        },
        { label: '创建连接线' },
      );
    },

    createEdgeFromConnection: (connection) => {
      const state = get();
      const { source, target, sourceHandle, targetHandle } = connection;
      if (!source || !target || source === target) return null;
      const sourceNode = state.nodes.find((n) => n.id === source);
      const targetNode = state.nodes.find((n) => n.id === target);
      if (!sourceNode || !targetNode) return null;
      const exists = state.edges.some(
        (e) =>
          e.source === source &&
          e.target === target &&
          (e.sourceHandle ?? null) === (sourceHandle ?? null) &&
          (e.targetHandle ?? null) === (targetHandle ?? null),
      );
      if (exists) return null;
      const edge = createMindEdge(source, target, sourceHandle ?? null, targetHandle ?? null);
      get().addEdge(edge);
      return edge.id;
    },

    reconnectEdge: (edgeId, connection) => {
      const state = get();
      const edge = state.edges.find((e) => e.id === edgeId);
      if (!edge) return false;
      const { source, target, sourceHandle, targetHandle } = connection;
      if (!source || !target || source === target) return false;
      const duplicate = state.edges.some(
        (e) =>
          e.id !== edgeId &&
          e.source === source &&
          e.target === target &&
          (e.sourceHandle ?? null) === (sourceHandle ?? null) &&
          (e.targetHandle ?? null) === (targetHandle ?? null),
      );
      if (duplicate) return false;
      const unchanged =
        edge.source === source &&
        edge.target === target &&
        (edge.sourceHandle ?? null) === (sourceHandle ?? null) &&
        (edge.targetHandle ?? null) === (targetHandle ?? null);
      if (unchanged) return true;
      mutate(
        (d) => {
          const targetEdge = d.edges.find((e) => e.id === edgeId);
          if (!targetEdge) return;
          targetEdge.source = source;
          targetEdge.target = target;
          targetEdge.sourceHandle = sourceHandle ?? null;
          targetEdge.targetHandle = targetHandle ?? null;
        },
        { label: '修改连接线端点' },
      );
      return true;
    },

    removeElements: (nodeIds, edgeIds, label = '删除') => {
      const state = get();
      const nodeSet = new Set(nodeIds);
      const edgeSet = new Set(edgeIds);
      const hasNode = state.nodes.some((n) => nodeSet.has(n.id));
      const hasEdge = state.edges.some(
        (e) => edgeSet.has(e.id) || nodeSet.has(e.source) || nodeSet.has(e.target),
      );
      if (!hasNode && !hasEdge) return;
      mutate(
        (d) => {
          d.nodes = d.nodes.filter((n) => !nodeSet.has(n.id));
          for (const n of d.nodes) {
            if (n.type === 'group') {
              n.data.memberIds = n.data.memberIds.filter((m) => !nodeSet.has(m));
            }
          }
          d.edges = d.edges.filter(
            (e) => !edgeSet.has(e.id) && !nodeSet.has(e.source) && !nodeSet.has(e.target),
          );
        },
        { label },
      );
    },

    removeSelected: () => {
      const state = get();
      const nodeIds = state.nodes.filter((n) => n.selected).map((n) => n.id);
      const edgeIds = state.edges.filter((e) => e.selected).map((e) => e.id);
      if (nodeIds.length === 0 && edgeIds.length === 0) return;
      get().removeElements(nodeIds, edgeIds, '删除选中对象');
    },

    patchTextNode: (id, patch, options) => {
      mutate(
        (d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node && node.type === 'text') {
            if (patch.title !== undefined) node.data.title = patch.title;
            if (patch.body !== undefined) node.data.body = patch.body;
            if (patch.cardType !== undefined) node.data.cardType = patch.cardType;
          }
        },
        { label: '修改文字', ...options },
      );
    },

    patchTextStyle: (id, patch, options) => {
      mutate(
        (d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node && node.type === 'text') Object.assign(node.data.style, patch);
        },
        { label: '修改卡片样式', ...options },
      );
    },

    applyCardType: (id, cardType) => {
      const preset = CARD_TYPE_MAP[cardType];
      if (!preset) return;
      mutate(
        (d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node && node.type === 'text') {
            node.data.cardType = cardType;
            node.data.style = { ...preset.style };
          }
        },
        { label: '切换卡片类型' },
      );
    },

    patchImageNode: (id, patch, options) => {
      mutate(
        (d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node && node.type === 'image') Object.assign(node.data, patch);
        },
        { label: '修改图片', ...options },
      );
    },

    patchImageStyle: (id, patch, options) => {
      mutate(
        (d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node && node.type === 'image') Object.assign(node.data.style, patch);
        },
        { label: '修改图片样式', ...options },
      );
    },

    patchGroupData: (id, patch, options) => {
      mutate(
        (d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node && node.type === 'group') Object.assign(node.data, patch);
        },
        { label: '修改分组', ...options },
      );
    },

    patchEdge: (id, patch, options) => {
      mutate(
        (d) => {
          const edge = d.edges.find((e) => e.id === id);
          if (!edge) return;
          if (patch.relation) Object.assign(edge.data.relation, patch.relation);
          if (patch.style) Object.assign(edge.data.style, patch.style);
        },
        { label: '修改连接线', ...options },
      );
    },

    setNodeRect: (id, rect, options) => {
      mutate(
        (d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (!node) return;
          const min = minSizeFor(node);
          if (rect.x !== undefined) node.position.x = rect.x;
          if (rect.y !== undefined) node.position.y = rect.y;
          if (rect.width !== undefined) node.width = clamp(rect.width, min.width, 6000);
          if (rect.height !== undefined) node.height = clamp(rect.height, min.height, 6000);
          node.style = { ...node.style, width: node.width, height: node.height };
        },
        { label: '调整节点大小', ...options },
      );
    },

    setCanvas: (patch, options) => {
      mutate(
        (d) => {
          Object.assign(d.canvas, patch);
        },
        { label: '修改画布设置', ...options },
      );
    },

    setViewport: (viewport) => {
      set(
        produce(get(), (d) => {
          d.viewport = { ...viewport };
        }),
      );
    },

    applyNodeChanges: (changes) => {
      if (changes.length === 0) return;
      const selectChanges = changes.filter((c) => c.type === 'select');
      const removeChanges = changes.filter((c) => c.type === 'remove');
      const positionChanges = changes.filter((c) => c.type === 'position');
      const otherChanges = changes.filter((c) => c.type === 'add' || c.type === 'replace');

      if (selectChanges.length > 0) {
        set(
          produce(get(), (d) => {
            for (const c of selectChanges) {
              if (c.type !== 'select') continue;
              const node = d.nodes.find((n) => n.id === c.id);
              if (node) node.selected = c.selected;
            }
          }),
        );
      }

      if (removeChanges.length > 0) {
        get().removeElements(
          removeChanges.map((c) => c.id),
          [],
          '删除节点',
        );
      }

      if (positionChanges.length > 0 || otherChanges.length > 0) {
        mutate(
          (d) => {
            const before = new Map<string, { x: number; y: number }>();
            for (const n of d.nodes) before.set(n.id, { x: n.position.x, y: n.position.y });
            const next = applyNodeChanges([...positionChanges, ...otherChanges], d.nodes) as CanvasNode[];
            // Moving a group frame moves all of its members by the same delta.
            for (const n of next) {
              if (n.type !== 'group') continue;
              const old = before.get(n.id);
              if (!old) continue;
              const dx = n.position.x - old.x;
              const dy = n.position.y - old.y;
              if (dx === 0 && dy === 0) continue;
              for (const memberId of n.data.memberIds) {
                const member = next.find((m) => m.id === memberId);
                if (member) {
                  member.position = { x: member.position.x + dx, y: member.position.y + dy };
                }
              }
            }
            d.nodes = next;
          },
          { label: '移动节点' },
        );
      }
    },

    applyEdgeChanges: (changes) => {
      if (changes.length === 0) return;
      const selectChanges = changes.filter((c) => c.type === 'select');
      const removeChanges = changes.filter((c) => c.type === 'remove');
      const rest = changes.filter((c) => c.type !== 'select' && c.type !== 'remove');

      if (selectChanges.length > 0) {
        set(
          produce(get(), (d) => {
            for (const c of selectChanges) {
              if (c.type !== 'select') continue;
              const edge = d.edges.find((e) => e.id === c.id);
              if (edge) edge.selected = c.selected;
            }
          }),
        );
      }

      if (removeChanges.length > 0) {
        get().removeElements(
          [],
          removeChanges.map((c) => c.id),
          '删除连接线',
        );
      }

      if (rest.length > 0) {
        mutate(
          (d) => {
            d.edges = applyEdgeChanges(rest, d.edges) as MindEdge[];
          },
          { label: '修改连接线' },
        );
      }
    },

    beginTx: () => {
      const state = get();
      if (state.tx) return;
      set(
        produce(state, (d) => {
          d.tx = { snapshot: snapshotOf(state), rev: state.rev };
          d.lastCoalesce = null;
        }),
      );
    },

    endTx: (label = '编辑') => {
      const state = get();
      if (!state.tx) return;
      const tx = state.tx;
      const changed = state.rev !== tx.rev;
      set(
        produce(state, (d) => {
          if (changed) {
            d.past.push({ label, snapshot: tx.snapshot });
            if (d.past.length > HISTORY_LIMIT) d.past.splice(0, d.past.length - HISTORY_LIMIT);
            d.future = [];
            d.lastCoalesce = null;
          }
          d.tx = null;
        }),
      );
    },

    undo: () => {
      if (get().tx) get().endTx();
      const state = get();
      if (state.past.length === 0) return;
      const entry = state.past[state.past.length - 1];
      const current = snapshotOf(state);
      const keepSelected = selectedIdsOf(state);
      set(
        produce(state, (d) => {
          d.past.pop();
          d.future.push({ label: entry.label, snapshot: current });
          applySnapshot(d, entry.snapshot, keepSelected);
          d.rev += 1;
          d.dirty = true;
          d.updatedAt = new Date().toISOString();
          if (d.saveStatus !== 'saving') d.saveStatus = 'dirty';
          d.tx = null;
          d.lastCoalesce = null;
        }),
      );
    },

    redo: () => {
      if (get().tx) get().endTx();
      const state = get();
      if (state.future.length === 0) return;
      const entry = state.future[state.future.length - 1];
      const current = snapshotOf(state);
      const keepSelected = selectedIdsOf(state);
      set(
        produce(state, (d) => {
          d.future.pop();
          d.past.push({ label: entry.label, snapshot: current });
          applySnapshot(d, entry.snapshot, keepSelected);
          d.rev += 1;
          d.dirty = true;
          d.updatedAt = new Date().toISOString();
          if (d.saveStatus !== 'saving') d.saveStatus = 'dirty';
          d.tx = null;
          d.lastCoalesce = null;
        }),
      );
    },

    selectAll: () => {
      set(
        produce(get(), (d) => {
          for (const n of d.nodes) n.selected = true;
          for (const e of d.edges) e.selected = false;
        }),
      );
    },

    clearSelection: () => {
      set(
        produce(get(), (d) => {
          for (const n of d.nodes) n.selected = false;
          for (const e of d.edges) e.selected = false;
        }),
      );
    },

    selectNodes: (ids, additive = false) => {
      const idSet = new Set(ids);
      set(
        produce(get(), (d) => {
          for (const n of d.nodes) {
            n.selected = additive ? n.selected || idSet.has(n.id) : idSet.has(n.id);
          }
          if (!additive) for (const e of d.edges) e.selected = false;
        }),
      );
    },

    selectEdge: (id) => {
      set(
        produce(get(), (d) => {
          for (const n of d.nodes) n.selected = false;
          for (const e of d.edges) e.selected = id !== null && e.id === id;
        }),
      );
    },

    arrangeSelection: (mode) => {
      const state = get();
      const ids = new Set(state.nodes.filter((n) => n.selected).map((n) => n.id));
      if (ids.size === 0) return;
      mutate(
        (d) => {
          const ordered = normalizeNodeOrder(d.nodes);
          const groups = ordered.filter((n) => n.type === 'group');
          const regular = ordered.filter((n) => n.type !== 'group');
          const moveIn = (list: CanvasNode[]): CanvasNode[] => {
            const picked = list.filter((n) => ids.has(n.id));
            const rest = list.filter((n) => !ids.has(n.id));
            if (picked.length === 0) return list;
            if (mode === 'front') return [...rest, ...picked];
            if (mode === 'back') return [...picked, ...rest];
            const next = [...list];
            if (mode === 'forward') {
              for (let i = next.length - 2; i >= 0; i--) {
                if (ids.has(next[i].id) && !ids.has(next[i + 1].id)) {
                  [next[i], next[i + 1]] = [next[i + 1], next[i]];
                }
              }
            } else {
              for (let i = 1; i < next.length; i++) {
                if (ids.has(next[i].id) && !ids.has(next[i - 1].id)) {
                  [next[i], next[i - 1]] = [next[i - 1], next[i]];
                }
              }
            }
            return next;
          };
          const nextGroups = moveIn(groups);
          const nextRegular = moveIn(regular);
          const finalOrder = [...nextGroups, ...nextRegular];
          const zById = new Map<string, number>();
          finalOrder.forEach((n, i) => zById.set(n.id, i + 1));
          d.nodes = d.nodes.map((n) => ({ ...n, zIndex: zById.get(n.id) ?? n.zIndex }));
        },
        { label: '调整图层顺序' },
      );
    },

    alignSelection: (mode) => {
      const state = get();
      const selected = state.nodes.filter((n) => n.selected);
      if (selected.length < 2) return;
      const bounds = unionRects(selected.map((n) => ({ x: n.position.x, y: n.position.y, width: n.width, height: n.height })));
      if (!bounds) return;
      mutate(
        (d) => {
          for (const n of d.nodes) {
            if (!n.selected) continue;
            if (mode === 'left') n.position.x = bounds.x;
            if (mode === 'centerX') n.position.x = bounds.x + (bounds.width - n.width) / 2;
            if (mode === 'right') n.position.x = bounds.x + bounds.width - n.width;
            if (mode === 'top') n.position.y = bounds.y;
            if (mode === 'centerY') n.position.y = bounds.y + (bounds.height - n.height) / 2;
            if (mode === 'bottom') n.position.y = bounds.y + bounds.height - n.height;
          }
        },
        { label: '对齐节点' },
      );
    },

    distributeSelection: (axis) => {
      const state = get();
      const selected = state.nodes.filter((n) => n.selected);
      if (selected.length < 3) return;
      const horizontal = axis === 'horizontal';
      const sorted = [...selected].sort((a, b) =>
        horizontal
          ? a.position.x + a.width / 2 - (b.position.x + b.width / 2)
          : a.position.y + a.height / 2 - (b.position.y + b.height / 2),
      );
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const startCenter = horizontal ? first.position.x + first.width / 2 : first.position.y + first.height / 2;
      const endCenter = horizontal ? last.position.x + last.width / 2 : last.position.y + last.height / 2;
      const step = (endCenter - startCenter) / (sorted.length - 1);
      const positions = new Map<string, number>();
      sorted.forEach((n, i) => {
        const center = startCenter + step * i;
        positions.set(n.id, horizontal ? center - n.width / 2 : center - n.height / 2);
      });
      mutate(
        (d) => {
          for (const n of d.nodes) {
            const pos = positions.get(n.id);
            if (pos === undefined) continue;
            if (horizontal) n.position.x = pos;
            else n.position.y = pos;
          }
        },
        { label: '等距分布节点' },
      );
    },

    groupSelection: () => {
      const state = get();
      const members = state.nodes.filter((n) => n.selected && n.type !== 'group');
      if (members.length === 0) return null;
      const bounds = getBounds(members);
      if (!bounds) return null;
      const padX = 28;
      const padTop = 44;
      const padBottom = 28;
      const count = state.nodes.filter((n) => n.type === 'group').length;
      const group = createGroupNode(
        { x: bounds.x - padX, y: bounds.y - padTop },
        bounds.width + padX * 2,
        bounds.height + padTop + padBottom,
        members.map((m) => m.id),
        `分组 ${count + 1}`,
        1,
      );
      group.selected = true;
      mutate(
        (d) => {
          for (const n of d.nodes) n.selected = false;
          for (const e of d.edges) e.selected = false;
          d.nodes.push(group);
          d.nodes = normalizeNodeOrder(d.nodes);
        },
        { label: '创建分组' },
      );
      return group.id;
    },

    ungroupSelection: () => {
      const state = get();
      const groups = state.nodes.filter((n) => n.selected && n.type === 'group');
      if (groups.length === 0) return;
      get().removeElements(groups.map((g) => g.id), [], '取消分组');
    },

    copySelection: () => {
      const data = collectForClipboard(get());
      if (!data) return 0;
      clipboard = data;
      pasteCounter = 0;
      return data.nodes.length;
    },

    cutSelection: () => {
      const count = get().copySelection();
      if (count > 0) get().removeSelected();
      return count;
    },

    pasteClipboard: () => {
      if (!clipboard) return 0;
      pasteCounter += 1;
      return insertClipboard(clipboard, 24 * pasteCounter, '粘贴');
    },

    duplicateSelection: () => {
      const data = collectForClipboard(get());
      if (!data) return 0;
      return insertClipboard(data, 24, '复制节点');
    },

    markSaving: () => {
      const state = get();
      set(
        produce(state, (d) => {
          d.saveStatus = 'saving';
          d.savingRev = state.rev;
          d.saveError = null;
        }),
      );
    },

    markSaved: (filePath) => {
      const state = get();
      const stillDirty = state.rev !== state.savingRev;
      set(
        produce(state, (d) => {
          if (filePath) d.filePath = filePath;
          d.savingRev = null;
          d.lastSavedAt = Date.now();
          d.saveError = null;
          d.dirty = stillDirty;
          d.saveStatus = stillDirty ? 'dirty' : 'saved';
        }),
      );
    },

    markSaveError: (message) => {
      set(
        produce(get(), (d) => {
          d.saveStatus = 'error';
          d.saveError = message;
          d.savingRev = null;
        }),
      );
    },

    markDirty: () => {
      set(
        produce(get(), (d) => {
          d.dirty = true;
          if (d.saveStatus !== 'saving') d.saveStatus = 'dirty';
        }),
      );
    },
  };
});

/* ------------------------------------------------------------------ */
/* Selectors                                                           */
/* ------------------------------------------------------------------ */

export function selectedNodes(state: Pick<DocumentState, 'nodes'>): CanvasNode[] {
  return state.nodes.filter((n) => n.selected);
}

export function selectedEdges(state: Pick<DocumentState, 'edges'>): MindEdge[] {
  return state.edges.filter((e) => e.selected);
}

export function canUndo(state: Pick<DocumentState, 'past' | 'tx' | 'rev'>): boolean {
  return state.past.length > 0 || Boolean(state.tx && state.tx.rev !== state.rev);
}

export function canRedo(state: Pick<DocumentState, 'future'>): boolean {
  return state.future.length > 0;
}

export type { DocumentState as DocStoreState };
