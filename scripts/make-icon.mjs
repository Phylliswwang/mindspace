/**
 * Generates build/icon.png (256x256) and build/icon.ico without native image
 * dependencies. The icon is a rounded indigo gradient tile with a white
 * three-node knowledge graph.
 */
import { deflateSync } from 'node:zlib';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pngToIco from 'png-to-ico';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 256;
const SS = 3; // supersampling factor
const W = SIZE * SS;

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
function smoothAlpha(d) {
  // d is distance in 256-space; convert to a soft edge
  return Math.max(0, Math.min(1, 0.5 - d * (W / SIZE) * 0.9));
}

function sample(x, y) {
  // background rounded tile
  const tile = sdRoundRect(x, y, 128, 128, 118, 118, 58);
  if (tile > 2) return [0, 0, 0, 0];
  const t = Math.max(0, Math.min(1, (x + y) / 512));
  // gradient: indigo (#5B5BF0) -> violet (#8B5CF6) -> fuchsia hint
  let r = mix(79, 139, t);
  let g = mix(70, 92, t);
  let b = mix(229, 246, t);
  // soft top-left highlight
  const hl = Math.max(0, 1 - Math.hypot(x - 70, y - 60) / 190) * 0.22;
  r = mix(r, 255, hl);
  g = mix(g, 255, hl);
  b = mix(b, 255, hl);

  // network: center node + two satellites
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
  // white strokes slightly translucent
  const la = smoothAlpha(line) * 0.85;
  r = mix(r, 255, la);
  g = mix(g, 255, la);
  b = mix(b, 255, la);
  const na = smoothAlpha(nodes);
  r = mix(r, 255, na);
  g = mix(g, 255, na);
  b = mix(b, 255, na);
  // accent center dot
  const dot = sdCircle(x, y, c1.x, c1.y, 7);
  const da = smoothAlpha(dot);
  r = mix(r, 253, da);
  g = mix(g, 230, da);
  b = mix(b, 138, da);

  return [r, g, b, smoothAlpha(tile)];
}

async function main() {
  const hi = new Float32Array(W * W * 4);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const [r, g, b, a] = sample((x + 0.5) / SS, (y + 0.5) / SS);
      const i = (y * W + x) * 4;
      hi[i] = r * a;
      hi[i + 1] = g * a;
      hi[i + 2] = b * a;
      hi[i + 3] = a;
    }
  }
  const out = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
          r += hi[i];
          g += hi[i + 1];
          b += hi[i + 2];
          a += hi[i + 3];
        }
      }
      const n = SS * SS;
      a /= n;
      const o = (y * SIZE + x) * 4;
      out[o] = a > 0.0001 ? Math.round(Math.max(0, Math.min(255, r / a / n))) : 0;
      out[o + 1] = a > 0.0001 ? Math.round(Math.max(0, Math.min(255, g / a / n))) : 0;
      out[o + 2] = a > 0.0001 ? Math.round(Math.max(0, Math.min(255, b / a / n))) : 0;
      out[o + 3] = Math.round(Math.max(0, Math.min(255, a * 255)));
    }
  }
  const png = encodePng(SIZE, SIZE, out);
  const buildDir = path.join(root, 'build');
  await fs.mkdir(buildDir, { recursive: true });
  await fs.writeFile(path.join(buildDir, 'icon.png'), png);
  const ico = await pngToIco(png);
  await fs.writeFile(path.join(buildDir, 'icon.ico'), ico);
  console.log('[icon] wrote build/icon.png and build/icon.ico');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
