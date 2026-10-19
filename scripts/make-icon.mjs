// Prepares build resources:
//  - build/icon.ico + build/icon.png, rendered procedurally (no binary assets in git)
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

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function render(size) {
  const buf = Buffer.alloc(size * size * 4);
  const r = 0.22; // corner radius (fraction)
  const c1 = [203, 166, 247]; // catppuccin mauve
  const c2 = [137, 180, 250]; // catppuccin blue
  const M = [[0.28, 0.72, 0.28, 0.3], [0.28, 0.3, 0.5, 0.56], [0.5, 0.56, 0.72, 0.3], [0.72, 0.3, 0.72, 0.72]];
  const w = 0.075;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      // rounded square SDF
      const qx = Math.abs(u - 0.5) - (0.5 - r), qy = Math.abs(v - 0.5) - (0.5 - r);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      const aBg = Math.max(0, Math.min(1, 0.5 - d * size));
      const t = (u + v) / 2;
      let col = c1.map((a, i) => a + (c2[i] - a) * t);
      const dm = Math.min(...M.map((s) => segDist(u, v, ...s))) - w;
      const aM = Math.max(0, Math.min(1, 0.5 - dm * size));
      col = col.map((cc, i) => cc + ([30, 30, 46][i] - cc) * aM);
      const o = (y * size + x) * 4;
      buf[o] = col[0];
      buf[o + 1] = col[1];
      buf[o + 2] = col[2];
      buf[o + 3] = Math.round(aBg * 255);
    }
  }
  return png(size, buf);
}

const sizes = [256, 64, 48, 32, 16];
const images = sizes.map(render);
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
      const [r, g, b] = pixel(x, y);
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

/** Logo coverage (0..1) of the "M" mark inside a rounded square at (cx,cy,size). */
function logo(x, y, cx, cy, size) {
  const u = (x - cx) / size + 0.5, v = (y - cy) / size + 0.5;
  if (u < -0.1 || u > 1.1 || v < -0.1 || v > 1.1) return { bg: 0, m: 0, u, v };
  const r = 0.22;
  const qx = Math.abs(u - 0.5) - (0.5 - r), qy = Math.abs(v - 0.5) - (0.5 - r);
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  const M = [[0.28, 0.72, 0.28, 0.3], [0.28, 0.3, 0.5, 0.56], [0.5, 0.56, 0.72, 0.3], [0.72, 0.3, 0.72, 0.72]];
  const dm = Math.min(...M.map((s) => segDist(u, v, ...s))) - 0.075;
  return { bg: Math.max(0, Math.min(1, 0.5 - d * size)), m: Math.max(0, Math.min(1, 0.5 - dm * size)), u, v };
}
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const MAUVE = [203, 166, 247], BLUE = [137, 180, 250], BASE = [30, 30, 46], CRUST = [17, 17, 27];

// Welcome/finish sidebar: 164x314, dark gradient with soft glow and the logo.
writeFileSync(
  'build/installerSidebar.bmp',
  bmp(164, 314, (x, y) => {
    let c = mix(CRUST, BASE, y / 314);
    const glow = Math.max(0, 1 - Math.hypot(x - 82, y - 120) / 150);
    c = mix(c, mix(MAUVE, BLUE, y / 314), glow * 0.35);
    const l = logo(x, y, 82, 120, 72);
    if (l.bg > 0) c = mix(c, mix(MAUVE, BLUE, (l.u + l.v) / 2), l.bg);
    if (l.m > 0) c = mix(c, BASE, l.m * l.bg);
    // thin accent rule under the logo
    if (y >= 190 && y <= 191 && x > 42 && x < 122) c = mix(c, MAUVE, 0.8);
    return c;
  }),
);

// Inner-page header: 150x57, light background (MUI header text is dark) + logo.
writeFileSync(
  'build/installerHeader.bmp',
  bmp(150, 57, (x, y) => {
    let c = [255, 255, 255];
    const l = logo(x, y, 122, 28, 36);
    if (l.bg > 0) c = mix(c, mix(MAUVE, BLUE, (l.u + l.v) / 2), l.bg);
    if (l.m > 0) c = mix(c, BASE, l.m * l.bg);
    return c;
  }),
);

const nsh = 'build/installer.nsh';
const text = readFileSync(nsh);
if (!(text[0] === 0xef && text[1] === 0xbb && text[2] === 0xbf)) writeFileSync(nsh, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), text]));
console.log('build/icon.ico, icon.png, installerSidebar.bmp, installerHeader.bmp written; installer.nsh has UTF-8 BOM');
