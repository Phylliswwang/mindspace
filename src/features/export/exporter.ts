import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type { CanvasNode, MindEdge } from '../../shared/types';
import { getBounds, type Rect } from '../../lib/geometry';
import { useDocStore } from '../../store/documentStore';
import { ExportStage } from './ExportStage';

export type ExportScope = 'all' | 'selection';
export type ExportScale = 1 | 2 | 3;

export interface PdfOptions {
  pageSize: 'a4' | 'a3' | 'custom';
  customWidth: number;
  customHeight: number;
  orientation: 'portrait' | 'landscape';
  fitMode: 'single' | 'tile';
}

export interface ExportRequest {
  format: 'png' | 'pdf';
  scope: ExportScope;
  scale: ExportScale;
  background: 'white' | 'transparent';
  pdf: PdfOptions;
}

export interface ExportScopeData {
  nodes: CanvasNode[];
  edges: MindEdge[];
}

const EXPORT_PADDING = 60;
const MAX_CANVAS_DIMENSION = 16000;
const MAX_CANVAS_AREA = 120_000_000;

export function collectExportScope(scope: ExportScope): ExportScopeData {
  const state = useDocStore.getState();
  if (scope === 'all') {
    return { nodes: state.nodes, edges: state.edges };
  }
  const selected = state.nodes.filter((n) => n.selected);
  const ids = new Set(selected.map((n) => n.id));
  // Exporting a selected group includes its members.
  for (const n of selected) {
    if (n.type === 'group') {
      for (const memberId of n.data.memberIds) {
        if (state.nodes.some((x) => x.id === memberId)) ids.add(memberId);
      }
    }
  }
  return {
    nodes: state.nodes.filter((n) => ids.has(n.id)),
    edges: state.edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
  };
}

export function computeExportBounds(nodes: CanvasNode[]): Rect | null {
  const raw = getBounds(nodes);
  if (!raw) return null;
  const x = Math.floor(raw.x - EXPORT_PADDING);
  const y = Math.floor(raw.y - EXPORT_PADDING);
  return {
    x,
    y,
    width: Math.ceil(raw.width + EXPORT_PADDING * 2),
    height: Math.ceil(raw.height + EXPORT_PADDING * 2),
  };
}

export function effectiveRatio(width: number, height: number, requested: number): number {
  let ratio = requested;
  const maxSide = Math.max(width, height);
  if (maxSide * ratio > MAX_CANVAS_DIMENSION) ratio = MAX_CANVAS_DIMENSION / maxSide;
  if (width * height * ratio * ratio > MAX_CANVAS_AREA) {
    ratio = Math.sqrt(MAX_CANVAS_AREA / (width * height));
  }
  return Math.max(0.2, ratio);
}

/** Page geometry in millimetres for a given PDF configuration. */
export function resolvePdfPageSize(options: PdfOptions): { width: number; height: number } {
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  let a: number;
  let b: number;
  if (options.pageSize === 'a4') {
    a = 210;
    b = 297;
  } else if (options.pageSize === 'a3') {
    a = 297;
    b = 420;
  } else {
    a = clamp(Number.isFinite(options.customWidth) ? options.customWidth : 210, 50, 2000);
    b = clamp(Number.isFinite(options.customHeight) ? options.customHeight : 297, 50, 2000);
  }
  const shortSide = Math.min(a, b);
  const longSide = Math.max(a, b);
  return options.orientation === 'portrait'
    ? { width: shortSide, height: longSide }
    : { width: longSide, height: shortSide };
}

export const PDF_MARGIN_MM = 10;
const TILE_PX_PER_MM = 10;

export function estimatePdfPages(options: PdfOptions, stageWidth: number, stageHeight: number, masterRatio: number): number {
  if (options.fitMode === 'single') return 1;
  const page = resolvePdfPageSize(options);
  const contentW = page.width - PDF_MARGIN_MM * 2;
  const contentH = page.height - PDF_MARGIN_MM * 2;
  const ratio = effectiveRatio(stageWidth, stageHeight, masterRatio);
  const pxW = stageWidth * ratio;
  const pxH = stageHeight * ratio;
  const cols = Math.max(1, Math.ceil(pxW / TILE_PX_PER_MM / contentW));
  const rows = Math.max(1, Math.ceil(pxH / TILE_PX_PER_MM / contentH));
  return cols * rows;
}

async function waitForStageAssets(stage: HTMLElement): Promise<void> {
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  } catch {
    /* ignore */
  }
  const images = Array.from(stage.querySelectorAll('img'));
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            img.decode().then(() => resolve(), () => resolve());
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 4000);
        }),
    ),
  );
  // Two animation frames so layout and decoded images are painted.
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

async function mountStage(
  nodes: CanvasNode[],
  edges: MindEdge[],
  bounds: Rect,
  background: string,
): Promise<{ element: HTMLDivElement; cleanup: () => void }> {
  const host = document.createElement('div');
  host.className = 'export-host';
  host.style.cssText = 'position:fixed;left:-100000px;top:0;z-index:-1;pointer-events:none;';
  document.body.appendChild(host);
  const root = createRoot(host);
  let stageEl: HTMLDivElement | null = null;
  root.render(
    createElement(ExportStage, {
      nodes,
      edges,
      bounds,
      background,
      ref: (el: HTMLDivElement | null) => {
        stageEl = el;
      },
    }),
  );
  const started = performance.now();
  while (!stageEl && performance.now() - started < 4000) {
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  if (!stageEl) {
    root.unmount();
    host.remove();
    throw new Error('导出画布初始化失败');
  }
  const element = stageEl;
  return {
    element,
    cleanup: () => {
      root.unmount();
      host.remove();
    },
  };
}

async function captureStage(
  stage: HTMLDivElement,
  requestedRatio: number,
  backgroundColor: string | undefined,
): Promise<HTMLCanvasElement> {
  await waitForStageAssets(stage);
  const width = stage.offsetWidth;
  const height = stage.offsetHeight;
  if (!width || !height) throw new Error('导出区域尺寸无效');
  const ratio = effectiveRatio(width, height, requestedRatio);
  const canvas = await toCanvas(stage, {
    pixelRatio: ratio,
    backgroundColor,
    width,
    height,
    cacheBust: false,
    style: { transform: 'none', margin: '0' },
  });
  return canvas;
}

/** Builds a jsPDF document from the rendered master canvas. */
export function buildPdf(canvas: HTMLCanvasElement, options: PdfOptions): jsPDF {
  const page = resolvePdfPageSize(options);
  const pw = page.width;
  const ph = page.height;
  const orientation = pw > ph ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: [pw, ph], compress: true });
  const margin = PDF_MARGIN_MM;
  const contentW = pw - margin * 2;
  const contentH = ph - margin * 2;
  const imgRatio = canvas.width / canvas.height;

  if (options.fitMode === 'single') {
    let w = contentW;
    let h = w / imgRatio;
    if (h > contentH) {
      h = contentH;
      w = h * imgRatio;
    }
    const data = canvas.toDataURL('image/jpeg', 0.95);
    doc.addImage(data, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h, undefined, 'FAST');
    return doc;
  }

  // Multi-page tiling: slice the master canvas into page-sized tiles.
  const fullWmm = canvas.width / TILE_PX_PER_MM;
  const fullHmm = canvas.height / TILE_PX_PER_MM;
  const cols = Math.max(1, Math.ceil(fullWmm / contentW));
  const rows = Math.max(1, Math.ceil(fullHmm / contentH));
  const tileW = Math.ceil(canvas.width / cols);
  const tileH = Math.ceil(canvas.height / rows);
  const tile = document.createElement('canvas');
  tile.width = tileW;
  tile.height = tileH;
  const ctx = tile.getContext('2d');
  if (!ctx) throw new Error('无法创建分页画布');
  const tileRatio = tileW / tileH;
  let drawW = contentW;
  let drawH = drawW / tileRatio;
  if (drawH > contentH) {
    drawH = contentH;
    drawW = drawH * tileRatio;
  }
  const offsetX = margin + (contentW - drawW) / 2;
  const offsetY = margin + (contentH - drawH) / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!(r === 0 && c === 0)) doc.addPage([pw, ph], orientation);
      const sx = c * tileW;
      const sy = r * tileH;
      const sw = Math.min(tileW, canvas.width - sx);
      const sh = Math.min(tileH, canvas.height - sy);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, tileW, tileH);
      ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      doc.addImage(tile.toDataURL('image/jpeg', 0.92), 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
    }
  }
  return doc;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function safeName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
  return cleaned || 'MindSpace';
}

function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export async function runExport(request: ExportRequest): Promise<{ canceled: boolean; path?: string }> {
  const scope = collectExportScope(request.scope);
  if (scope.nodes.length === 0) {
    throw new Error(request.scope === 'selection' ? '当前没有选中的节点，无法导出选中区域' : '画布为空，没有可导出的内容');
  }
  const bounds = computeExportBounds(scope.nodes);
  if (!bounds) throw new Error('无法计算导出范围');
  if (bounds.width <= 0 || bounds.height <= 0) throw new Error('导出范围无效');

  const isPdf = request.format === 'pdf';
  const masterRatio = isPdf ? Math.max(2, request.scale) : request.scale;
  const stageBackground = isPdf ? '#FFFFFF' : request.background === 'white' ? '#FFFFFF' : 'transparent';
  const captureBackground = stageBackground === 'transparent' ? undefined : stageBackground;

  const stage = await mountStage(scope.nodes, scope.edges, bounds, stageBackground);
  try {
    const canvas = await captureStage(stage.element, masterRatio, captureBackground);
    const base = safeName(useDocStore.getState().name || 'MindSpace');
    const stamp = timestamp();

    if (!isPdf) {
      const dataUrl = canvas.toDataURL('image/png');
      const result = await window.mindspace.savePng(dataUrl, `${base}-${stamp}.png`);
      if (result.error) throw new Error(result.error);
      return { canceled: result.canceled, path: result.path };
    }

    const doc = buildPdf(canvas, request.pdf);
    const buffer = doc.output('arraybuffer') as ArrayBuffer;
    const base64 = arrayBufferToBase64(buffer);
    const result = await window.mindspace.savePdf(base64, `${base}-${stamp}.pdf`);
    if (result.error) throw new Error(result.error);
    return { canceled: result.canceled, path: result.path };
  } finally {
    stage.cleanup();
  }
}
