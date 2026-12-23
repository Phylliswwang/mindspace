// Shared harness + helpers for the MindSpace E2E suite.
//
// Every suite launches the real Electron app (built output in dist/ + dist-electron/) with
// Playwright and drives it like a user. A read-only debug hook (window.__mindspaceDebug,
// installed in src/lib/debug.ts) is used to assert on the document / UI stores.
import { _electron as electron } from 'playwright';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, copyFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const electronPath = require('electron');
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const fsx = { readFileSync, writeFileSync, existsSync, readdirSync, rmSync, copyFileSync, mkdirSync };

/* ------------------------------------------------------------------ */
/* Tiny test harness                                                   */
/* ------------------------------------------------------------------ */

const totals = { passed: 0, failed: 0, failures: [] };
let currentSuite = '';

export function startSuite(title) {
  currentSuite = title;
  console.log(`\n=== ${title} ===`);
}
export function section(title) {
  console.log(`\n- ${title}`);
}
export function record(ok, name, detail = '') {
  if (ok) {
    totals.passed += 1;
    console.log(`  PASS ${name}`);
  } else {
    totals.failed += 1;
    const line = `[${currentSuite}] ${name}${detail ? ` -- ${detail}` : ''}`;
    totals.failures.push(line);
    console.log(`  FAIL ${name}${detail ? ` -- ${detail}` : ''}`);
  }
}
export function assert(name, cond, detail = '') {
  record(Boolean(cond), name, detail);
}
export function assertEq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  record(a === e, name, a === e ? '' : `expected ${e}, got ${a}`);
}
export function assertNear(name, actual, expected, tolerance = 0.01) {
  const ok = typeof actual === 'number' && Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
  record(ok, name, ok ? '' : `expected ${expected} (±${tolerance}), got ${actual}`);
}
export function assertMatch(name, actual, regex) {
  const ok = typeof actual === 'string' && regex.test(actual);
  record(ok, name, ok ? '' : `expected match ${regex}, got ${JSON.stringify(actual)}`);
}
export function assertIncludes(name, haystack, needle) {
  const ok = typeof haystack === 'string' && haystack.includes(needle);
  record(ok, name, ok ? '' : `expected ${JSON.stringify(haystack)} to include ${JSON.stringify(needle)}`);
}
export function getTotals() {
  return totals;
}

/* ------------------------------------------------------------------ */
/* Environment + app launcher                                          */
/* ------------------------------------------------------------------ */

const envDirs = [];
const pwDirs = new Set();

function listPlaywrightArtifacts() {
  try {
    return new Set(readdirSync(os.tmpdir()).filter((n) => n.startsWith('playwright-artifacts-')));
  } catch {
    return new Set();
  }
}

export function createEnv(prefix) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), `mindspace-e2e-${prefix}-`));
  envDirs.push(tmp);
  const testDir = path.join(tmp, 'test');
  const imagesDir = path.join(testDir, 'images');
  const savedDir = path.join(tmp, 'saved');
  const userData = path.join(tmp, 'userdata');
  for (const dir of [testDir, imagesDir, savedDir, userData]) mkdirSync(dir, { recursive: true });
  return { tmp, testDir, imagesDir, savedDir, userData };
}

/** Removes every temporary environment created since the last call (used after green suites). */
export function cleanupEnvs() {
  for (const dir of envDirs.splice(0)) {
    if (!dir.startsWith(path.join(os.tmpdir(), 'mindspace-e2e-'))) continue;
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 });
    } catch (err) {
      console.warn(`cleanup failed for ${dir}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  for (const dir of pwDirs) {
    if (!dir.startsWith(path.join(os.tmpdir(), 'playwright-artifacts-'))) continue;
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
    } catch {
      /* empty artifacts folder is harmless */
    }
  }
  pwDirs.clear();
}

/** Launches the built app. MINDSPACE_TEST_DIR mocks all native dialogs deterministically. */
export async function launchApp(env) {
  const pwBefore = listPlaywrightArtifacts();
  const app = await electron.launch({
    executablePath: electronPath,
    args: ['.'],
    cwd: ROOT,
    env: { ...process.env, MINDSPACE_TEST_DIR: env.testDir, MINDSPACE_USER_DATA: env.userData },
  });
  for (const name of listPlaywrightArtifacts()) {
    if (!pwBefore.has(name)) pwDirs.add(path.join(os.tmpdir(), name));
  }
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.waitForSelector('[data-testid="project-menu-button"]', { timeout: 20000 });
  await page.waitForTimeout(700);
  return { app, page, errors };
}

/* ------------------------------------------------------------------ */
/* Image / export fixtures                                             */
/* ------------------------------------------------------------------ */

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** Minimal PNG encoder for fixtures. pixelFn(x, y) -> [r, g, b, a]. */
export function makePng(w, h, pixelFn) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      const o = y * stride + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 01-red.png: 320x200, left half red (239,68,68) / right half blue (59,130,246). 02-green.png: 200x200 green. */
export function writeImageFixtures(imagesDir) {
  writeFileSync(
    path.join(imagesDir, '01-red.png'),
    makePng(320, 200, (x) => (x < 160 ? [239, 68, 68, 255] : [59, 130, 246, 255])),
  );
  return imagesDir;
}
export function writeGreenFixture(imagesDir) {
  writeFileSync(path.join(imagesDir, '02-green.png'), makePng(200, 200, () => [34, 197, 94, 255]));
}

export function pngIhdr(buf) {
  return {
    sig: buf.subarray(0, 8).toString('hex'),
    w: buf.readUInt32BE(16),
    h: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
  };
}
/** Decodes PNG bytes inside the renderer (via canvas) and returns RGBA at each [name, x, y] point. */
export function pngPixels(page, buf, points) {
  return page.evaluate(
    async ({ b64, points }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const out = {};
      for (const [name, x, y] of points) out[name] = Array.from(ctx.getImageData(x, y, 1, 1).data);
      return out;
    },
    { b64: buf.toString('base64'), points },
  );
}
export function pdfInfo(buf) {
  const s = buf.toString('latin1');
  const pages = (s.match(/\/Type\s*\/Page\b/g) || []).length;
  const boxes = [...s.matchAll(/\/MediaBox\s*\[([^\]]+)\]/g)].map((m) => m[1].trim());
  return { header: s.slice(0, 8), pages, boxes, size: buf.length };
}

/* ------------------------------------------------------------------ */
/* Page helpers                                                        */
/* ------------------------------------------------------------------ */

export function attach(page) {
  const sleep = (ms) => page.waitForTimeout(ms);

  const state = () =>
    page.evaluate(() => {
      const d = window.__mindspaceDebug.doc();
      const u = window.__mindspaceDebug.ui();
      return {
        name: d.name,
        filePath: d.filePath,
        projectId: d.projectId,
        dirty: !!d.dirty,
        saveStatus: d.saveStatus,
        saveError: d.saveError,
        nodes: d.nodes.map((n) => {
          const base = {
            id: n.id,
            type: n.type,
            sel: !!n.selected,
            x: n.position.x,
            y: n.position.y,
            w: n.width,
            h: n.height,
            z: n.zIndex ?? 0,
          };
          if (n.type === 'text') {
            return { ...base, title: n.data.title, body: n.data.body, cardType: n.data.cardType, style: { ...n.data.style } };
          }
          if (n.type === 'image') {
            return {
              ...base,
              name: n.data.name,
              mime: n.data.mime,
              natW: n.data.naturalWidth,
              natH: n.data.naturalHeight,
              rot: n.data.rotation,
              keep: !!n.data.keepAspectRatio,
              dataUrlLen: n.data.dataUrl.length,
              dataUrlHead: n.data.dataUrl.slice(0, 30),
              style: { ...n.data.style, crop: { ...n.data.style.crop } },
            };
          }
          return {
            ...base,
            label: n.data.label,
            memberIds: [...n.data.memberIds],
            color: n.data.color,
            background: n.data.background,
          };
        }),
        edges: d.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sh: e.sourceHandle ?? null,
          th: e.targetHandle ?? null,
          sel: !!e.selected,
          relation: { ...e.data.relation },
          style: { ...e.data.style },
        })),
        canvas: { ...d.canvas },
        viewport: { ...d.viewport },
        past: d.past.map((p) => p.label),
        future: d.future.map((p) => p.label),
        tx: !!d.tx,
        rev: d.rev,
        tool: u.tool,
        editingNodeId: u.editingNodeId,
        editingEdgeId: u.editingEdgeId,
        guides: u.guides.map((g) => ({ ...g })),
        spacePanning: !!u.spacePanning,
        confirm: u.confirm
          ? {
              title: u.confirm.title,
              message: u.confirm.message,
              confirmLabel: u.confirm.confirmLabel,
              cancelLabel: u.confirm.cancelLabel,
              alternateLabel: u.confirm.alternateLabel,
            }
          : null,
        exportDialog: { ...u.exportDialog },
        shortcutsOpen: !!u.shortcutsOpen,
        toast: u.toast ? { kind: u.toast.kind, message: u.toast.message } : null,
      };
    });

  const addCard = async (x, y, title, body) => {
    await page.mouse.dblclick(x, y);
    await sleep(380);
    await page.keyboard.type(title);
    if (body) {
      await page.keyboard.press('Tab');
      await page.keyboard.type(body);
    }
    await page.keyboard.press('Escape');
    await sleep(280);
  };

  /** Bounding box of a CSS selector match (document order). */
  const box = (selector, index = 0) =>
    page.evaluate(
      ({ selector, index }) => {
        const el = document.querySelectorAll(selector)[index];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
      },
      { selector, index },
    );

  /** Bounding box of a React Flow node wrapper by node id. */
  const nodeBox = (id) =>
    page.evaluate((id) => {
      const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
    }, id);

  /** Click a node at a fractional position (default avoids the center handle lines). */
  const clickNode = async (id, fx = 0.2, fy = 0.25) => {
    const b = await nodeBox(id);
    if (!b) throw new Error(`node not found: ${id}`);
    await page.mouse.click(b.x + b.w * fx, b.y + b.h * fy);
    await sleep(280);
  };

  const drag = async (x1, y1, x2, y2, { steps = 25, hold = 80 } = {}) => {
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps });
    await page.mouse.move(x2, y2, { steps });
    if (hold) await sleep(hold);
    await page.mouse.up();
    await sleep(320);
  };

  const handleCenter = (nodeId, handleId) =>
    page.evaluate(
      ({ nodeId, handleId }) => {
        const el = document.querySelector(
          `.react-flow__node[data-id="${CSS.escape(nodeId)}"] .react-flow__handle[data-handleid="${handleId}"]`,
        );
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      },
      { nodeId, handleId },
    );

  /** Viewport currently stored in the document (written by React Flow when a pan/zoom ends). */
  const viewportNow = () =>
    page.evaluate(() => {
      const v = window.__mindspaceDebug?.doc().viewport;
      return v ? { x: v.x, y: v.y, zoom: v.zoom } : null;
    });

  const viewportMatches = (a, b) =>
    !!a && !!b && Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.zoom - b.zoom) < 1e-6;

  /** Pans the canvas back to `target` with a middle-button drag on an empty pane spot. */
  const restoreViewport = async (target) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await viewportNow();
      if (viewportMatches(cur, target)) return true;
      const spot = await page.evaluate(() => {
        const rf = document.querySelector('.react-flow');
        if (!rf) return null;
        const r = rf.getBoundingClientRect();
        for (let y = r.bottom - 36; y > r.top + 36; y -= 28) {
          for (let x = r.left + 36; x < r.right - 36; x += 36) {
            const el = document.elementFromPoint(x, y);
            if (!el || !el.closest('.react-flow__pane')) continue;
            if (el.closest('.react-flow__node, .react-flow__edge, .react-flow__panel, .ms-guide')) continue;
            return { x, y };
          }
        }
        return null;
      });
      if (!spot) return false;
      const dx = target.x - cur.x;
      const dy = target.y - cur.y;
      await page.mouse.move(spot.x, spot.y);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(spot.x + dx / 2, spot.y + dy / 2, { steps: 8 });
      await page.mouse.move(spot.x + dx, spot.y + dy, { steps: 8 });
      await page.mouse.up({ button: 'middle' });
      await sleep(260);
    }
    return viewportMatches(await viewportNow(), target);
  };

  /**
   * Drags from a fixed start point (anchor or reconnect handle) onto a target anchor.
   * Usually the target stays put. Under heavy load React Flow's connection auto-pan can rarely fire
   * without the pointer being near a canvas edge, shifting the viewport mid-drag so the fixed target
   * coordinates go stale. In that case we re-locate the live target anchor, re-aim, and afterwards
   * restore the viewport so later coordinate-based steps stay valid.
   */
  const dragOntoHandle = async (start, resolveTarget) => {
    let target = await resolveTarget();
    if (!start || !target) return false;
    const vpBefore = await viewportNow();
    await page.mouse.move(start.x, start.y);
    await sleep(40);
    await page.mouse.down();
    await page.mouse.move((start.x + target.x) / 2, (start.y + target.y) / 2 - 24, { steps: 10 });
    await sleep(30);
    for (let attempt = 0; attempt < 4; attempt++) {
      await page.mouse.move(target.x, target.y, { steps: 12 });
      await sleep(150);
      const overTarget = await page.evaluate(
        () => !!document.querySelector('.react-flow__handle.connectingto'),
      );
      if (overTarget) break;
      const live = await resolveTarget();
      if (!live) break;
      target = live;
      const center = await page.evaluate(() => {
        const r = document.querySelector('.react-flow')?.getBoundingClientRect();
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 520, y: 400 };
      });
      await page.mouse.move(center.x, center.y, { steps: 8 });
      await sleep(40);
    }
    await page.mouse.up();
    await sleep(380);
    const vpAfter = await viewportNow();
    if (vpBefore && vpAfter && !viewportMatches(vpBefore, vpAfter)) {
      await restoreViewport(vpBefore);
    }
    return true;
  };

  /** Drags from one anchor to another anchor to create a connection. */
  const connect = async (fromId, fromHandle, toId, toHandle) => {
    const a = await handleCenter(fromId, fromHandle);
    const b = await handleCenter(toId, toHandle);
    if (!a || !b) throw new Error(`handle not found: ${fromId}.${fromHandle} -> ${toId}.${toHandle}`);
    await dragOntoHandle(a, () => handleCenter(toId, toHandle));
  };

  /** Point on an edge's visible path at a fraction of its length, in client coordinates. */
  const edgePoint = (edgeId, fraction = 0.25) =>
    page.evaluate(
      ({ edgeId, fraction }) => {
        const g = document.querySelector(`.react-flow__edge[data-id="${CSS.escape(edgeId)}"]`);
        const p = g?.querySelector('.react-flow__edge-path');
        if (!p) return null;
        const len = p.getTotalLength();
        const pt = p.getPointAtLength(len * fraction);
        const m = p.getScreenCTM();
        if (!m) return null;
        const sp = new DOMPoint(pt.x, pt.y).matrixTransform(m);
        return { x: sp.x, y: sp.y, len };
      },
      { edgeId, fraction },
    );

  const clickEdge = async (edgeId, fraction = 0.25) => {
    const p = await edgePoint(edgeId, fraction);
    if (!p) throw new Error(`edge not found: ${edgeId}`);
    await page.mouse.click(p.x, p.y);
    await sleep(320);
  };

  /** Drags a reconnect handle (source|target) of the selected edge to a node anchor. */
  const reconnectEdge = async (edgeId, end, toId, toHandle) => {
    const updater = await box(
      `.react-flow__edge[data-id="${edgeId}"] .react-flow__edgeupdater-${end}`,
    );
    const target = await handleCenter(toId, toHandle);
    if (!updater || !target) throw new Error(`reconnect handle not found (${end})`);
    // The updater circle itself is the handle; its center is the circle's bounding-box center.
    const ux = updater.x + updater.w / 2;
    const uy = updater.y + updater.h / 2;
    await dragOntoHandle({ x: ux, y: uy }, () => handleCenter(toId, toHandle));
  };

  /** Sets a React range input through its native value setter so React sees the change. */
  const setRange = async (locator, value) => {
    await locator.evaluate((el, v) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, String(v));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await sleep(220);
  };

  /** Fills a number input and commits with Enter (also blurs it). */
  const setNumber = async (locator, value) => {
    await locator.fill(String(value));
    await locator.press('Enter');
    await sleep(280);
  };

  const swatch = async (label) => {
    await page.locator(`.inspector .swatch[aria-label="${label}"]`).click();
    await sleep(240);
  };

  const clickButton = async (locator, ms = 280) => {
    await locator.click();
    await sleep(ms);
  };

  const zoomText = () => page.locator('[data-testid="zoom-value"]').innerText();
  const statusText = () => page.locator('[data-testid="save-status"]').innerText();
  const inspectorTitle = () => page.locator('.inspector-title').innerText();
  const inspectorSub = () => page.locator('.inspector-sub').innerText();

  return {
    page,
    sleep,
    state,
    addCard,
    box,
    nodeBox,
    clickNode,
    drag,
    handleCenter,
    connect,
    edgePoint,
    clickEdge,
    reconnectEdge,
    setRange,
    setNumber,
    swatch,
    clickButton,
    zoomText,
    statusText,
    inspectorTitle,
    inspectorSub,
  };
}

/** Finds a node in a state snapshot by its visible title/label/name. */
export function byTitle(s, title) {
  return s.nodes.find((n) => (n.title ?? n.label ?? n.name) === title);
}

/** Runs one logical test group; an unexpected exception is recorded as a failure and the suite continues. */
export async function step(name, fn) {
  section(name);
  try {
    await fn();
  } catch (err) {
    record(false, `step crashed: ${err?.message ?? err}`);
    console.error(String(err?.stack ?? err).split('\n').slice(0, 5).join('\n'));
  }
}
