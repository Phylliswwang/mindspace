import type { Edge, Node, XYPosition } from '@xyflow/react';

export type XY = XYPosition;

/* ------------------------------------------------------------------ */
/* Text cards                                                          */
/* ------------------------------------------------------------------ */

export type CardType =
  | 'normal'
  | 'core'
  | 'subtopic'
  | 'question'
  | 'conclusion'
  | 'important'
  | 'todo';

export type TextAlign = 'left' | 'center' | 'right';

export interface TextStyle {
  background: string;
  color: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  shadow: boolean;
}

export interface TextNodeData extends Record<string, unknown> {
  title: string;
  body: string;
  cardType: CardType;
  style: TextStyle;
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

export interface ImageCrop {
  /** Percentages (0 - 45) removed from each side. */
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type ImageFit = 'cover' | 'contain' | 'fill';

export interface ImageStyle {
  borderRadius: number;
  borderColor: string;
  borderWidth: number;
  shadow: boolean;
  opacity: number;
  objectFit: ImageFit;
  crop: ImageCrop;
}

export interface ImageNodeData extends Record<string, unknown> {
  assetId: string;
  name: string;
  mime: string;
  /** Self-contained base64 data URL. Never a temporary file path. */
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  keepAspectRatio: boolean;
  /** Degrees, -180..180 */
  rotation: number;
  style: ImageStyle;
}

/* ------------------------------------------------------------------ */
/* Groups                                                              */
/* ------------------------------------------------------------------ */

export interface GroupNodeData extends Record<string, unknown> {
  label: string;
  color: string;
  background: string;
  /** Nodes visually contained in this group frame. Moving the frame moves them. */
  memberIds: string[];
}

/* ------------------------------------------------------------------ */
/* Nodes                                                               */
/* ------------------------------------------------------------------ */

export type TextNode = Node<TextNodeData, 'text'> & { width: number; height: number };
export type ImageNode = Node<ImageNodeData, 'image'> & { width: number; height: number };
export type GroupNode = Node<GroupNodeData, 'group'> & { width: number; height: number };

export type CanvasNode = TextNode | ImageNode | GroupNode;
export type CanvasNodeType = CanvasNode['type'];

/* ------------------------------------------------------------------ */
/* Relations & edges                                                   */
/* ------------------------------------------------------------------ */

export type RelationType =
  | 'subordinate'
  | 'inclusion'
  | 'parallel'
  | 'composition'
  | 'causality'
  | 'derivation'
  | 'contrast'
  | 'association'
  | 'example'
  | 'explanation'
  | 'evidence'
  | 'rebuttal'
  | 'precondition'
  | 'sequence'
  | 'citation'
  | 'custom';

export type RelationCategory = 'logical' | 'supplementary';

export interface RelationPreset {
  type: RelationType;
  label: string;
  category: RelationCategory;
  description: string;
}

/** Semantic part of a relation. Independent from visual styling. */
export interface RelationInfo {
  type: RelationType;
  /** Display name. Defaults to the preset label but is user editable. */
  name: string;
  showLabel: boolean;
}

export type EdgePath = 'straight' | 'step' | 'bezier';
export type LineStyle = 'solid' | 'dashed' | 'dotted';
export type ArrowType = 'none' | 'end' | 'both';

/** Visual part of a relation. Independent from semantics. */
export interface EdgeStyle {
  path: EdgePath;
  lineStyle: LineStyle;
  arrow: ArrowType;
  color: string;
  width: number;
  labelBg: string;
  labelColor: string;
}

export interface EdgeData extends Record<string, unknown> {
  relation: RelationInfo;
  style: EdgeStyle;
}

export type HandleSide = 'top' | 'right' | 'bottom' | 'left';

export type MindEdge = Edge<EdgeData> & {
  data: EdgeData;
  sourceHandle: string | null;
  targetHandle: string | null;
};

/* ------------------------------------------------------------------ */
/* Canvas & project                                                    */
/* ------------------------------------------------------------------ */

export type CanvasBackground = 'dots' | 'grid' | 'solid';

export interface CanvasSettings {
  background: CanvasBackground;
  backgroundColor: string;
  gridSize: number;
  snapToGrid: boolean;
  showGuides: boolean;
  snapToNodes: boolean;
}

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export const SCHEMA_VERSION = 1;

export interface ProjectFile {
  schemaVersion: number;
  meta: ProjectMeta;
  canvas: CanvasSettings;
  viewport: ViewportState;
  nodes: CanvasNode[];
  edges: MindEdge[];
}

/** Snapshot used for undo/redo and autosave payloads (no transient UI state). */
export interface DocumentSnapshot {
  nodes: CanvasNode[];
  edges: MindEdge[];
  canvas: CanvasSettings;
}

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';

export type ToolId = 'select' | 'pan' | 'text' | 'image' | 'connect' | 'group';

export interface GuideLine {
  orientation: 'vertical' | 'horizontal';
  /** Position in flow coordinates */
  position: number;
  start: number;
  end: number;
}
