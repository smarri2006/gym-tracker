// Generates the app icons: a black-and-white dumbbell in true isometric view, rendered
// with a tiny signed-distance-field ray marcher. No dependencies; writes RGB PNGs.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

// ---------- vector helpers ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => mul(a, 1 / Math.hypot(a[0], a[1], a[2]));
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

// ---------- geometry ----------
// The dumbbell lies along world Z and is rotationally symmetric, so its SDF is a 2D SDF of
// its profile in (a, r) = (|z|, distance from the axis). Each part is a rounded box in that
// plane centred on r = 0, which revolves into a cylinder with bevelled edges.
const roundBox = (pa, pr, ca, ha, hr, rad) => {
  const qa = Math.abs(pa - ca) - ha + rad, qr = Math.abs(pr) - hr + rad;
  return Math.hypot(Math.max(qa, 0), Math.max(qr, 0)) + Math.min(Math.max(qa, qr), 0) - rad;
};
// [a0, a1, radius, bevel]
const PARTS = [
  [-1.00, 1.00, 0.075, 0.02], // bar (spans the centre so there is no seam at a = 0)
  [-0.44, 0.44, 0.095, 0.03], // grip
  [0.50, 0.58, 0.14, 0.015],  // inner collar
  [0.58, 0.75, 0.56, 0.022],  // large plate
  [0.765, 0.89, 0.43, 0.02],  // small plate
  [0.89, 0.99, 0.17, 0.02]    // end cap
];
// Shallow ring grooves on the plate faces (subtracted): [faceA, rInner, rOuter, depth]
const GROOVES = [
  [0.58, 0.22, 0.47, 0.022],  // inner face of the large plate
  [0.89, 0.21, 0.35, 0.02]    // outer face of the small plate
];
function sdf(p) {
  const a = Math.abs(p[2]), r = Math.hypot(p[0], p[1]);
  let d = Infinity;
  for (const [a0, a1, rad, bev] of PARTS) d = Math.min(d, roundBox(a, r, (a0 + a1) / 2, (a1 - a0) / 2, rad, bev));
  for (const [fa, r0, r1, depth] of GROOVES) {
    // shift r so the box covers r0..r1, i.e. an annulus once revolved
    d = Math.max(d, -roundBox(a, r - (r0 + r1) / 2, fa, depth, (r1 - r0) / 2, 0.008));
  }
  return d;
}
const BOUND = 1.12; // bounding-sphere radius of the whole object

// ---------- camera: true isometric, orthographic ----------
const FWD = norm([-1, -1, -1]);                 // looking from (1,1,1) toward the origin
const RIGHT = norm(cross(FWD, [0, 1, 0]));
const UP = cross(RIGHT, FWD);

// Fit the projected silhouette: sample the rim circles of every part.
function projectedBounds() {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [a0, a1, rad] of PARTS) for (const a of [a0, a1, -a0, -a1]) for (let i = 0; i < 360; i++) {
    const t = (i / 360) * 2 * Math.PI, p = [Math.cos(t) * rad, Math.sin(t) * rad, a];
    const x = dot(p, RIGHT), y = dot(p, UP);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, corner: Math.max(Math.hypot(x0, y0), Math.hypot(x1, y1)) };
}
const B = projectedBounds();
const FILL = 0.74; // fraction of the icon the dumbbell spans (keeps it inside the maskable safe zone)
const VIEW = Math.max(B.w, B.h) / FILL; // world units across the whole icon

// ---------- lighting ----------
const KEY = norm([-0.35, 1.0, 0.55]);   // mostly from above, a little from the front-left
const FILLL = norm([1.0, 0.25, -0.2]);  // weak fill from the right
const RIM = norm([0.4, 0.6, -1.0]);     // from behind, to separate the silhouette from black

function normal(p) {
  const e = 0.0015;
  const k = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]];
  let n = [0, 0, 0];
  for (const v of k) n = add(n, mul(v, sdf(add(p, mul(v, e)))));
  return norm(n);
}
function softShadow(p, l) {
  let res = 1, t = 0.02;
  for (let i = 0; i < 48 && t < 2.5; i++) {
    const h = sdf(add(p, mul(l, t)));
    if (h < 0.0005) return 0;
    res = Math.min(res, 10 * h / t);
    t += clamp(h, 0.01, 0.2);
  }
  return clamp(res);
}
function ao(p, n) {
  let occ = 0, w = 1;
  for (let i = 1; i <= 5; i++) {
    const h = 0.025 * i;
    occ += (h - sdf(add(p, mul(n, h)))) * w;
    w *= 0.7;
  }
  return clamp(1 - 2.2 * occ);
}

// Returns grey level in [0,1] for one orthographic ray, or -1 on a miss.
function trace(sx, sy) {
  const origin = add(add(mul(RIGHT, sx), mul(UP, sy)), mul(FWD, -3));
  // jump to the bounding sphere
  const b = dot(origin, FWD), c = dot(origin, origin) - BOUND * BOUND, disc = b * b - c;
  if (disc < 0) return -1;
  let t = -b - Math.sqrt(disc);
  const tEnd = -b + Math.sqrt(disc);
  for (let i = 0; i < 160 && t < tEnd; i++) {
    const p = add(origin, mul(FWD, t));
    const d = sdf(p);
    if (d < 0.0004) return shade(p);
    t += d * 0.9;
  }
  return -1;
}
function shade(p) {
  const n = normal(p), v = mul(FWD, -1);
  const occ = ao(p, n);
  const kd = Math.max(dot(n, KEY), 0) * softShadow(add(p, mul(n, 0.002)), KEY);
  const fd = Math.max(dot(n, FILLL), 0);
  const h = norm(add(KEY, v));
  const spec = Math.pow(Math.max(dot(n, h), 0), 60) * (kd > 0 ? 1 : 0);
  const fres = Math.pow(1 - Math.max(dot(n, v), 0), 3);
  const rim = Math.pow(Math.max(dot(n, RIM), 0), 2) * 0.35;
  let g = 0.03 + 1.05 * kd + 0.12 * fd + 0.7 * spec + 0.2 * fres + rim;
  g *= 0.3 + 0.7 * occ;
  return clamp(g / (1 + 0.35 * g) * 1.35); // soft shoulder so highlights reach white
}

// ---------- PNG ----------
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const S = 4; // S×S supersampling per pixel
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const u = (x + (sx + 0.5) / S) / size - 0.5, v = 0.5 - (y + (sy + 0.5) / S) / size;
        const g = trace(B.cx + u * VIEW, B.cy + v * VIEW);
        sum += g < 0 ? 0 : g; // background is pure black
      }
      const grey = Math.round(255 * Math.pow(sum / (S * S), 1 / 1.15));
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = raw[o + 1] = raw[o + 2] = grey;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = process.argv[2] ?? 'public/icons';
mkdirSync(outDir, { recursive: true });
for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
  writeFileSync(`${outDir}/${name}`, png(size));
  console.log('wrote', `${outDir}/${name}`);
}
