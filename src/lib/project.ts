import {
  CARD_TYPE_MAP,
  CARD_TYPE_PRESETS,
  DEFAULT_CANVAS_SETTINGS,
  DEFAULT_EDGE_STYLE,
  DEFAULT_GROUP_STYLE,
  DEFAULT_IMAGE_STYLE,
  DEFAULT_TEXT_STYLE,
  RELATION_MAP,
  RELATION_PRESETS,
} from '../shared/constants';
import {
  SCHEMA_VERSION,
  type CanvasNode,
  type CanvasSettings,
  type CardType,
  type DocumentSnapshot,
  type EdgeData,
  type EdgeStyle,
  type GroupNode,
  type GroupNodeData,
  type ImageNode,
  type ImageNodeData,
  type ImageStyle,
  type MindEdge,
  type ProjectFile,
  type RelationInfo,
  type RelationType,
  type TextNode,
  type TextNodeData,
  type TextStyle,
  type ViewportState,
} from '../shared/types';
import { isHexColor } from './color';
import { newId } from './id';

/* ------------------------------------------------------------------ */
/* Normalizers                                                         */
/* ------------------------------------------------------------------ */

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}
function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}
function hex(value: unknown, fallback: string): string {
  return isHexColor(value) ? value.toUpperCase() : fallback;
}

export function isCardType(value: unknown): value is CardType {
  return typeof value === 'string' && value in CARD_TYPE_MAP;
}
export function isRelationType(value: unknown): value is RelationType {
  return typeof value === 'string' && value in RELATION_MAP;
}

export function normalizeTextStyle(raw: unknown): TextStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_TEXT_STYLE;
  return {
    background: hex(r.background, d.background),
    color: hex(r.color, d.color),
    fontSize: Math.min(96, Math.max(8, num(r.fontSize, d.fontSize))),
    bold: bool(r.bold, d.bold),
    italic: bool(r.italic, d.italic),
    align: r.align === 'center' || r.align === 'right' ? r.align : 'left',
    borderColor: hex(r.borderColor, d.borderColor),
    borderWidth: Math.min(12, Math.max(0, num(r.borderWidth, d.borderWidth))),
    borderRadius: Math.min(48, Math.max(0, num(r.borderRadius, d.borderRadius))),
    shadow: bool(r.shadow, d.shadow),
  };
}

export function normalizeImageStyle(raw: unknown): ImageStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_IMAGE_STYLE;
  const cropRaw = (r.crop && typeof r.crop === 'object' ? r.crop : {}) as Record<string, unknown>;
  const clampCrop = (v: unknown): number => Math.min(45, Math.max(0, num(v, 0)));
  const fit = r.objectFit === 'contain' || r.objectFit === 'fill' ? r.objectFit : 'cover';
  return {
    borderRadius: Math.min(200, Math.max(0, num(r.borderRadius, d.borderRadius))),
    borderColor: hex(r.borderColor, d.borderColor),
    borderWidth: Math.min(12, Math.max(0, num(r.borderWidth, d.borderWidth))),
    shadow: bool(r.shadow, d.shadow),
    opacity: Math.min(1, Math.max(0.1, num(r.opacity, d.opacity))),
    objectFit: fit,
    crop: {
      top: clampCrop(cropRaw.top),
      right: clampCrop(cropRaw.right),
      bottom: clampCrop(cropRaw.bottom),
      left: clampCrop(cropRaw.left),
    },
  };
}

export function normalizeEdgeStyle(raw: unknown): EdgeStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_EDGE_STYLE;
  return {
    path: r.path === 'straight' || r.path === 'step' ? r.path : 'bezier',
    lineStyle: r.lineStyle === 'dashed' || r.lineStyle === 'dotted' ? r.lineStyle : 'solid',
    arrow: r.arrow === 'none' || r.arrow === 'both' ? r.arrow : 'end',
    color: hex(r.color, d.color),
    width: Math.min(12, Math.max(1, num(r.width, d.width))),
    labelBg: hex(r.labelBg, d.labelBg),
    labelColor: hex(r.labelColor, d.labelColor),
  };
}

export function normalizeRelation(raw: unknown): RelationInfo {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const type: RelationType = isRelationType(r.type) ? r.type : 'association';
  const name = typeof r.name === 'string' && r.name.trim().length > 0 ? r.name : RELATION_MAP[type].label;
  return { type, name, showLabel: bool(r.showLabel, true) };
}

export function normalizeCanvasSettings(raw: unknown): CanvasSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CANVAS_SETTINGS;
  return {
    background: r.background === 'grid' || r.background === 'solid' ? r.background : 'dots',
    backgroundColor: hex(r.backgroundColor, d.backgroundColor),
    gridSize: Math.min(80, Math.max(8, num(r.gridSize, d.gridSize))),
    snapToGrid: bool(r.snapToGrid, d.snapToGrid),
    showGuides: bool(r.showGuides, d.showGuides),
    snapToNodes: bool(r.snapToNodes, d.snapToNodes),
  };
}

export function normalizeViewport(raw: unknown): ViewportState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    x: num(r.x, 0),
    y: num(r.y, 0),
    zoom: Math.min(4, Math.max(0.05, num(r.zoom, 1))),
  };
}

/** Produces a plain, serializable node without transient interaction state. */
export function cleanNode(node: CanvasNode): CanvasNode {
  const base = {
    id: node.id,
    position: { x: node.position.x, y: node.position.y },
    width: node.width,
    height: node.height,
    zIndex: node.zIndex ?? 1,
    selected: false,
    dragging: false,
    style: { width: node.width, height: node.height },
  };
  if (node.type === 'text') {
    const clean: TextNode = {
      ...base,
      type: 'text',
      data: {
        title: node.data.title,
        body: node.data.body,
        cardType: node.data.cardType,
        style: { ...node.data.style },
      },
    };
    return clean;
  }
  if (node.type === 'image') {
    const clean: ImageNode = {
      ...base,
      type: 'image',
      data: {
        ...node.data,
        style: { ...node.data.style, crop: { ...node.data.style.crop } },
      },
    };
    return clean;
  }
  const clean: GroupNode = {
    ...base,
    type: 'group',
    data: { ...node.data, memberIds: [...node.data.memberIds] },
  };
  return clean;
}

export function cleanEdge(edge: MindEdge): MindEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle ?? null,
    targetHandle: edge.targetHandle ?? null,
    type: 'relation',
    selected: false,
    zIndex: edge.zIndex ?? 0,
    data: {
      relation: { ...edge.data.relation },
      style: { ...edge.data.style },
    },
  };
}

export function snapshotOf(doc: {
  nodes: CanvasNode[];
  edges: MindEdge[];
  canvas: CanvasSettings;
}): DocumentSnapshot {
  return {
    nodes: doc.nodes.map(cleanNode),
    edges: doc.edges.map(cleanEdge),
    canvas: { ...doc.canvas },
  };
}

/* ------------------------------------------------------------------ */
/* Factories                                                           */
/* ------------------------------------------------------------------ */

export function createEmptyProject(name = '未命名项目'): ProjectFile {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: { id: newId('prj'), name, createdAt: now, updatedAt: now },
    canvas: { ...DEFAULT_CANVAS_SETTINGS },
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [],
    edges: [],
  };
}

export interface CreateTextNodeOptions {
  position: { x: number; y: number };
  cardType?: CardType;
  title?: string;
  body?: string;
  width?: number;
  height?: number;
  zIndex?: number;
}

export function createTextNode(options: CreateTextNodeOptions): TextNode {
  const cardType = options.cardType ?? 'normal';
  const preset = CARD_TYPE_MAP[cardType];
  const width = options.width ?? (cardType === 'core' ? 300 : 240);
  const height = options.height ?? (cardType === 'core' ? 132 : 112);
  return {
    id: newId('txt'),
    type: 'text',
    position: { x: Math.round(options.position.x), y: Math.round(options.position.y) },
    width,
    height,
    zIndex: options.zIndex,
    selected: false,
    data: {
      title: options.title ?? '',
      body: options.body ?? '',
      cardType,
      style: { ...preset.style },
    },
  };
}

export interface CreateImageNodeOptions {
  position: { x: number; y: number };
  assetId: string;
  name: string;
  mime: string;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  zIndex?: number;
}

export function createImageNode(options: CreateImageNodeOptions): ImageNode {
  const maxW = 360;
  const maxH = 300;
  const ratio = options.naturalWidth / Math.max(1, options.naturalHeight);
  let width = options.naturalWidth;
  let height = options.naturalHeight;
  if (width > maxW) {
    width = maxW;
    height = Math.round(width / ratio);
  }
  if (height > maxH) {
    height = maxH;
    width = Math.round(height * ratio);
  }
  width = Math.max(80, width);
  height = Math.max(60, height);
  return {
    id: newId('img'),
    type: 'image',
    position: { x: Math.round(options.position.x), y: Math.round(options.position.y) },
    width,
    height,
    zIndex: options.zIndex,
    selected: false,
    data: {
      assetId: options.assetId,
      name: options.name,
      mime: options.mime,
      dataUrl: options.dataUrl,
      naturalWidth: options.naturalWidth,
      naturalHeight: options.naturalHeight,
      keepAspectRatio: true,
      rotation: 0,
      style: { ...DEFAULT_IMAGE_STYLE, crop: { ...DEFAULT_IMAGE_STYLE.crop } },
    },
  };
}

export function createGroupNode(
  position: { x: number; y: number },
  width: number,
  height: number,
  memberIds: string[],
  label: string,
  zIndex?: number,
): GroupNode {
  return {
    id: newId('grp'),
    type: 'group',
    position: { x: Math.round(position.x), y: Math.round(position.y) },
    width: Math.round(width),
    height: Math.round(height),
    zIndex,
    selected: false,
    data: {
      label,
      color: DEFAULT_GROUP_STYLE.color,
      background: DEFAULT_GROUP_STYLE.background,
      memberIds: [...memberIds],
    },
  };
}

export function createMindEdge(
  source: string,
  target: string,
  sourceHandle: string | null,
  targetHandle: string | null,
  relationType: RelationType = 'association',
): MindEdge {
  const preset = RELATION_MAP[relationType];
  return {
    id: newId('rel'),
    source,
    target,
    sourceHandle,
    targetHandle,
    type: 'relation',
    selected: false,
    zIndex: 0,
    data: {
      relation: { type: preset.type, name: preset.label, showLabel: true },
      style: { ...DEFAULT_EDGE_STYLE },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Serialization / parsing                                             */
/* ------------------------------------------------------------------ */

export function serializeProject(project: ProjectFile): string {
  const payload: ProjectFile = {
    schemaVersion: SCHEMA_VERSION,
    meta: { ...project.meta },
    canvas: { ...project.canvas },
    viewport: { ...project.viewport },
    nodes: project.nodes.map(cleanNode),
    edges: project.edges.map(cleanEdge),
  };
  return JSON.stringify(payload);
}

function parseNode(raw: unknown, index: number): CanvasNode | null {
  if (!raw || typeof raw !== 'object') throw new Error(`第 ${index + 1} 个节点数据无效`);
  const r = raw as Record<string, unknown>;
  const id = r.id;
  if (typeof id !== 'string' || id.length === 0) throw new Error(`第 ${index + 1} 个节点缺少 ID`);
  const posRaw = (r.position && typeof r.position === 'object' ? r.position : {}) as Record<string, unknown>;
  const position = { x: num(posRaw.x, 0), y: num(posRaw.y, 0) };
  const width = Math.max(40, num(r.width, 240));
  const height = Math.max(40, num(r.height, 120));
  const zIndex = num(r.zIndex, 1);
  const dataRaw = (r.data && typeof r.data === 'object' ? r.data : {}) as Record<string, unknown>;

  if (r.type === 'text') {
    const cardType: CardType = isCardType(dataRaw.cardType) ? dataRaw.cardType : 'normal';
    const data: TextNodeData = {
      title: str(dataRaw.title, ''),
      body: str(dataRaw.body, ''),
      cardType,
      style: normalizeTextStyle(dataRaw.style),
    };
    return cleanNode({
      id,
      type: 'text',
      position,
      width,
      height,
      zIndex,
      data,
    });
  }

  if (r.type === 'image') {
    const dataUrl = dataRaw.dataUrl;
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      throw new Error(`第 ${index + 1} 个图片节点缺少内嵌图片数据`);
    }
    const data: ImageNodeData = {
      assetId: str(dataRaw.assetId, `asset_${id}`),
      name: str(dataRaw.name, '图片'),
      mime: str(dataRaw.mime, 'image/png'),
      dataUrl,
      naturalWidth: Math.max(1, num(dataRaw.naturalWidth, width)),
      naturalHeight: Math.max(1, num(dataRaw.naturalHeight, height)),
      keepAspectRatio: bool(dataRaw.keepAspectRatio, true),
      rotation: num(dataRaw.rotation, 0),
      style: normalizeImageStyle(dataRaw.style),
    };
    return cleanNode({ id, type: 'image', position, width, height, zIndex, data });
  }

  if (r.type === 'group') {
    const memberIds = Array.isArray(dataRaw.memberIds)
      ? dataRaw.memberIds.filter((m): m is string => typeof m === 'string')
      : [];
    const data: GroupNodeData = {
      label: str(dataRaw.label, '分组'),
      color: hex(dataRaw.color, DEFAULT_GROUP_STYLE.color),
      background: typeof dataRaw.background === 'string' ? dataRaw.background : DEFAULT_GROUP_STYLE.background,
      memberIds,
    };
    return cleanNode({ id, type: 'group', position, width, height, zIndex, data });
  }

  return null;
}

export function parseProject(content: string): ProjectFile {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    throw new Error('项目文件不是有效的 JSON，可能已损坏');
  }
  if (!raw || typeof raw !== 'object') throw new Error('项目文件内容无效');
  const r = raw as Record<string, unknown>;
  const version = num(r.schemaVersion, 0);
  if (version < 1) throw new Error('项目文件缺少版本信息，无法识别');
  if (version > SCHEMA_VERSION) {
    throw new Error(`项目文件由更新版本的 MindSpace 创建（格式版本 ${version}），当前版本仅支持到 ${SCHEMA_VERSION}`);
  }
  if (!Array.isArray(r.nodes)) throw new Error('项目文件缺少节点数据');

  const nodes: CanvasNode[] = [];
  const seen = new Set<string>();
  r.nodes.forEach((rawNode, i) => {
    const node = parseNode(rawNode, i);
    if (node && !seen.has(node.id)) {
      seen.add(node.id);
      nodes.push(node);
    }
  });

  const nodeIds = new Set(nodes.map((n) => n.id));
  // Sanitize group membership references
  for (const node of nodes) {
    if (node.type === 'group') {
      node.data.memberIds = node.data.memberIds.filter((m) => m !== node.id && nodeIds.has(m));
    }
  }

  const edges: MindEdge[] = [];
  const edgeIds = new Set<string>();
  const rawEdges = Array.isArray(r.edges) ? r.edges : [];
  rawEdges.forEach((rawEdge) => {
    if (!rawEdge || typeof rawEdge !== 'object') return;
    const e = rawEdge as Record<string, unknown>;
    if (typeof e.id !== 'string' || typeof e.source !== 'string' || typeof e.target !== 'string') return;
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) return;
    if (edgeIds.has(e.id)) return;
    const dataRaw = (e.data && typeof e.data === 'object' ? e.data : {}) as Record<string, unknown>;
    const data: EdgeData = {
      relation: normalizeRelation(dataRaw.relation),
      style: normalizeEdgeStyle(dataRaw.style),
    };
    edgeIds.add(e.id);
    edges.push(
      cleanEdge({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: typeof e.sourceHandle === 'string' ? e.sourceHandle : null,
        targetHandle: typeof e.targetHandle === 'string' ? e.targetHandle : null,
        type: 'relation',
        data,
        zIndex: 0,
      }),
    );
  });

  const metaRaw = (r.meta && typeof r.meta === 'object' ? r.meta : {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: {
      id: str(metaRaw.id, newId('prj')),
      name: str(metaRaw.name, '未命名项目') || '未命名项目',
      createdAt: str(metaRaw.createdAt, now),
      updatedAt: str(metaRaw.updatedAt, now),
    },
    canvas: normalizeCanvasSettings(r.canvas),
    viewport: normalizeViewport(r.viewport),
    nodes,
    edges,
  };
}

/** Ensures z-index values are normalized and groups always sit below regular nodes. */
export function normalizeNodeOrder(nodes: CanvasNode[]): CanvasNode[] {
  const indexed = nodes.map((node, index) => ({ node, index }));
  indexed.sort((a, b) => ((a.node.zIndex ?? 0) - (b.node.zIndex ?? 0)) || a.index - b.index);
  const groups = indexed.filter((x) => x.node.type === 'group');
  const rest = indexed.filter((x) => x.node.type !== 'group');
  return [...groups, ...rest].map((entry, i) => ({ ...entry.node, zIndex: i + 1 }));
}

export function nextZIndex(nodes: CanvasNode[]): number {
  return nodes.reduce((max, n) => Math.max(max, n.zIndex ?? 0), 0) + 1;
}

export function createStarterCardTypes(): CardType[] {
  return CARD_TYPE_PRESETS.map((p) => p.type);
}

export function defaultRelationName(type: RelationType): string {
  return RELATION_MAP[type].label;
}

export function relationPresetsByCategory() {
  return {
    logical: RELATION_PRESETS.filter((p) => p.category === 'logical'),
    supplementary: RELATION_PRESETS.filter((p) => p.category === 'supplementary'),
  };
}
