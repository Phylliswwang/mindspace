/**
 * Generates build/icon.icns for the macOS app bundle without native image
 * dependencies or macOS-only tools. The artwork matches scripts/make-icon.mjs
 * (rounded indigo gradient tile with a white three-node knowledge graph), and
 * the ICNS container embeds PNG representations from 16x16 up to 1024x1024.
 */
import { deflateSync } from 'node:zlib';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESIGN = 256;

// type -> pixel size. The icp* / ic1* entries cover both 1x and @2x Retina slots.
const ICNS_IMAGES = [
  { type: 'icp4', size: 16 },
  { type: 'icp5', size: 32 },
  { type: 'icp6', size: 64 },
  { type: 'ic07', size: 128 },
  { type: 'ic08', size: 256 },
  { type: 'ic09', size: 512 },
  { type: 'ic10', size: 1024 },
  { type: 'ic11', size: 32 },
  { type: 'ic12', size: 64 },
  { type: 'ic13', size: 256 },
  { type: 'ic14', size: 512 },
];

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- shape helpers (in 256-space coordinates) ----------
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}
function sdSegment(px, py, ax, ay, bx, by, r) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
}
function mix(a, b, t) {
  return a + (b - a) * t;
}
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** Analytic coverage for a signed distance, about one output pixel wide. */
function coverage(distance, pixelScale) {
  return clamp(0.5 - distance * pixelScale, 0, 1);
}

function sample(x, y, pixelScale) {
  // Background rounded tile.
  const tile = sdRoundRect(x, y, 128, 128, 118, 118, 58);
  const tileAlpha = coverage(tile, pixelScale);
  if (tileAlpha <= 0) return [0, 0, 0, 0];

  const t = clamp((x + y) / 512, 0, 1);
  // Gradient: indigo (#5B5BF0) -> violet (#8B5CF6) -> fuchsia hint.
  let r = mix(79, 139, t);
  let g = mix(70, 92, t);
  let b = mix(229, 246, t);
  // Soft top-left highlight.
  const hl = Math.max(0, 1 - Math.hypot(x - 70, y - 60) / 190) * 0.22;
  r = mix(r, 255, hl);
  g = mix(g, 255, hl);
  b = mix(b, 255, hl);

  // Network: center node + two satellites.
  const c1 = { x: 92, y: 128, r: 21 };
  const c2 = { x: 172, y: 82, r: 17 };
  const c3 = { x: 172, y: 174, r: 17 };
  const line = Math.min(
    sdSegment(x, y, c1.x, c1.y, c2.x, c2.y, 5.5),
    sdSegment(x, y, c1.x, c1.y, c3.x, c3.y, 5.5),
    sdSegment(x, y, c2.x, c2.y, c3.x, c3.y, 4),
  );
  const nodes = Math.min(
    sdCircle(x, y, c1.x, c1.y, c1.r),
    sdCircle(x, y, c2.x, c2.y, c2.r),
    sdCircle(x, y, c3.x, c3.y, c3.r),
  );

  // White strokes slightly translucent.
  const la = coverage(line, pixelScale) * 0.85;
  r = mix(r, 255, la);
  g = mix(g, 255, la);
  b = mix(b, 255, la);
  const na = coverage(nodes, pixelScale);
  r = mix(r, 255, na);
  g = mix(g, 255, na);
  b = mix(b, 255, na);
  // Accent center dot.
  const da = coverage(sdCircle(x, y, c1.x, c1.y, 7), pixelScale);
  r = mix(r, 253, da);
  g = mix(g, 230, da);
  b = mix(b, 138, da);

  return [r, g, b, tileAlpha];
}

function renderPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const pixelScale = size / DESIGN;
  const step = DESIGN / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = sample((x + 0.5) * step, (y + 0.5) * step, pixelScale);
      if (a <= 0.0001) continue;
      const o = (y * size + x) * 4;
      rgba[o] = Math.round(clamp(r, 0, 255));
      rgba[o + 1] = Math.round(clamp(g, 0, 255));
      rgba[o + 2] = Math.round(clamp(b, 0, 255));
      rgba[o + 3] = Math.round(clamp(a * 255, 0, 255));
    }
  }
  return encodePng(size, size, rgba);
}

async function main() {
  const pngCache = new Map();
  const entries = [];
  for (const { type, size } of ICNS_IMAGES) {
    let png = pngCache.get(size);
    if (!png) {
      png = renderPng(size);
      pngCache.set(size, png);
    }
    const entryHeader = Buffer.alloc(8);
    entryHeader.write(type, 0, 4, 'ascii');
    entryHeader.writeUInt32BE(png.length + 8, 4);
    entries.push(entryHeader, png);
  }

  const body = Buffer.concat(entries);
  const header = Buffer.alloc(8);
  header.write('icns', 0, 4, 'ascii');
  header.writeUInt32BE(body.length + 8, 4);
  const icns = Buffer.concat([header, body]);

  const outDir = path.join(root, 'build');
  const outPath = path.join(outDir, 'icon.icns');
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(outPath, icns);
  console.log(`[icon:mac] wrote build/icon.icns (${ICNS_IMAGES.length} icons, ${icns.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
