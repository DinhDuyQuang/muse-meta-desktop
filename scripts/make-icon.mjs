// Prepares build resources:
//  - build/icon.ico + build/icon.png: logo B (design/logo-b-bubble.svg), rendered
//    procedurally with 4x4 supersampling (no binary assets in git)
//  - build/installerSidebar.bmp + installerHeader.bmp in the same cream look
//  - ensures build/installer.nsh has a UTF-8 BOM (NSIS needs it for Vietnamese text)
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---- Logo B geometry (256 x 256 design units, design/logo-b-bubble.svg) -------
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const C = {
  bgTop: hex('#fbf6ee'),
  bgBottom: hex('#efe5d6'),
  bubble: hex('#ffffff'),
  outline: hex('#e2d6c4'),
  face: hex('#f7e9dc'),
  ink: hex('#2b2622'),
  cheek: hex('#f2a9a4'),
  badge: hex('#c94f63'),
  white: hex('#ffffff'),
};

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Approximate signed distance to an axis-aligned ellipse (negative inside). */
function ellipseSd(px, py, cx, cy, rx, ry) {
  const x = px - cx, y = py - cy;
  const f = (x * x) / (rx * rx) + (y * y) / (ry * ry) - 1;
  const g = Math.hypot((2 * x) / (rx * rx), (2 * y) / (ry * ry)) || 1e-6;
  return f / g;
}

const TAIL = [[74, 184], [66, 214], [100, 196]];
function triangleSd(px, py, t) {
  const [a, b, c] = t;
  const d = Math.min(segDist(px, py, ...a, ...b), segDist(px, py, ...b, ...c), segDist(px, py, ...c, ...a));
  const s = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
  const P = [px, py];
  const d1 = s(P, a, b), d2 = s(P, b, c), d3 = s(P, c, a);
  const inside = !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  return inside ? -d : d;
}

// Smile: quadratic (119,140) -> ctrl (128,148) -> (137,140), sampled as a polyline.
const SMILE = Array.from({ length: 13 }, (_, i) => {
  const t = i / 12;
  const u = 1 - t;
  return [u * u * 119 + 2 * u * t * 128 + t * t * 137, u * u * 140 + 2 * u * t * 148 + t * t * 140];
});
const smileDist = (px, py) => Math.min(...SMILE.slice(1).map((p, i) => segDist(px, py, ...SMILE[i], ...p)));

/** Rounded square (rx 58) signed distance. */
function squareSd(px, py) {
  const r = 58;
  const qx = Math.abs(px - 128) - (128 - r), qy = Math.abs(py - 128) - (128 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Color of one sample point in design units, painter's order; null = transparent. */
function sample(x, y) {
  if (squareSd(x, y) > 0) return null;
  const t = y / 256;
  let col = C.bgTop.map((v, i) => v + (C.bgBottom[i] - v) * t);
  const bubble = Math.min(ellipseSd(x, y, 128, 122, 86, 78), triangleSd(x, y, TAIL));
  if (bubble <= 2) col = bubble < -2 ? C.bubble : C.outline;
  if (ellipseSd(x, y, 128, 126, 50, 40) <= 0) col = C.face;
  if (ellipseSd(x, y, 110, 122, 6.5, 8.5) <= 0 || ellipseSd(x, y, 146, 122, 6.5, 8.5) <= 0) col = C.ink;
  if (ellipseSd(x, y, 96, 139, 9, 5.5) <= 0 || ellipseSd(x, y, 160, 139, 9, 5.5) <= 0) col = C.cheek;
  if (smileDist(x, y) <= 2) col = C.ink;
  if (Math.hypot(x - 196, y - 66) <= 14) {
    col = C.badge;
    if (segDist(x, y, 190, 66, 202, 66) <= 2 || segDist(x, y, 196, 60, 196, 72) <= 2) col = C.white;
  }
  return col;
}

const SS = 4;
/** Premultiplied-free RGBA of the logo pixel (px, py) of a `size`-px logo. */
function logoPixel(px, py, size) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let sy = 0; sy < SS; sy++) {
    for (let sx = 0; sx < SS; sx++) {
      const x = ((px + (sx + 0.5) / SS) / size) * 256;
      const y = ((py + (sy + 0.5) / SS) / size) * 256;
      const c = sample(x, y);
      if (!c) continue;
      r += c[0];
      g += c[1];
      b += c[2];
      a++;
    }
  }
  if (!a) return [0, 0, 0, 0];
  return [r / a, g / a, b / a, a / (SS * SS)];
}

function render(size) {
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = logoPixel(x, y, size);
      const o = (y * size + x) * 4;
      buf[o] = Math.round(r);
      buf[o + 1] = Math.round(g);
      buf[o + 2] = Math.round(b);
      buf[o + 3] = Math.round(a * 255);
    }
  }
  return buf;
}

const sizes = [256, 64, 48, 32, 16];
const rgba = sizes.map(render);
const images = rgba.map((buf, i) => png(sizes[i], buf));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const dir = Buffer.concat(
  sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s >= 256 ? 0 : s;
    e[1] = s >= 256 ? 0 : s;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(images[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += images[i].length;
    return e;
  }),
);
writeFileSync('build/icon.ico', Buffer.concat([header, dir, ...images]));
writeFileSync('build/icon.png', images[0]);

// ---- Wizard bitmaps (24-bit BMP, as NSIS MUI expects) -----------------------
function bmp(w, h, pixel) {
  const rowSize = Math.ceil((w * 3) / 4) * 4;
  const data = Buffer.alloc(rowSize * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y).map((v) => Math.max(0, Math.min(255, Math.round(v))));
      const o = (h - 1 - y) * rowSize + x * 3; // bottom-up
      data[o] = b;
      data[o + 1] = g;
      data[o + 2] = r;
    }
  }
  const head = Buffer.alloc(54);
  head.write('BM', 0, 'ascii');
  head.writeUInt32LE(54 + data.length, 2);
  head.writeUInt32LE(54, 10);
  head.writeUInt32LE(40, 14);
  head.writeInt32LE(w, 18);
  head.writeInt32LE(h, 22);
  head.writeUInt16LE(1, 26);
  head.writeUInt16LE(24, 28);
  head.writeUInt32LE(data.length, 34);
  return Buffer.concat([head, data]);
}

const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const CREAM = hex('#faf7f2'), CREAM2 = hex('#f3eee6'), ROSE = hex('#c94f63'), SHADOW = hex('#d9cfc1');

/** Composites a `size`-px logo whose top-left corner is (ox, oy) over `base`. */
function overLogo(base, x, y, ox, oy, size, cache) {
  const lx = x - ox, ly = y - oy;
  // soft drop shadow under the tile
  const sd = squareSd(((lx + 0.5) / size) * 256, ((ly - size * 0.04 + 0.5) / size) * 256) / (256 / size);
  let c = sd < 6 ? mix(base, SHADOW, Math.max(0, 1 - Math.max(0, sd) / 6) * 0.35) : base;
  if (lx < 0 || ly < 0 || lx >= size || ly >= size) return c;
  const [r, g, b, a] = cache[ly * size + lx];
  return a ? mix(c, [r, g, b], a) : c;
}
const logoCache = (size) => {
  const out = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out.push(logoPixel(x, y, size));
  return out;
};

// Welcome/finish sidebar: 164x314, cream gradient, logo B, thin rose rule.
const SIDE_LOGO = 96;
const sideCache = logoCache(SIDE_LOGO);
writeFileSync(
  'build/installerSidebar.bmp',
  bmp(164, 314, (x, y) => {
    let c = mix(CREAM, CREAM2, y / 314);
    c = overLogo(c, x, y, 82 - SIDE_LOGO / 2, 120 - SIDE_LOGO / 2, SIDE_LOGO, sideCache);
    if (y >= 190 && y <= 191 && x > 52 && x < 112) c = mix(c, ROSE, 0.85);
    return c;
  }),
);

// Inner-page header: 150x57, cream background (MUI header text is dark) + logo at the right.
const HEAD_LOGO = 40;
const headCache = logoCache(HEAD_LOGO);
writeFileSync(
  'build/installerHeader.bmp',
  bmp(150, 57, (x, y) => overLogo(CREAM, x, y, 150 - HEAD_LOGO - 10, Math.round((57 - HEAD_LOGO) / 2), HEAD_LOGO, headCache)),
);

const nsh = 'build/installer.nsh';
const text = readFileSync(nsh);
if (!(text[0] === 0xef && text[1] === 0xbb && text[2] === 0xbf)) writeFileSync(nsh, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), text]));
console.log('build/icon.ico, icon.png, installerSidebar.bmp, installerHeader.bmp written (logo B); installer.nsh has UTF-8 BOM');
