/**
 * A small 3D mannequin rig for the form animations, drawn as flat orange shapes.
 *
 * Proportions are measured from the muscle map figure (src/ui/bodyShapes.ts, 424 units tall,
 * shoulder joints at y 92, hip joints ~212, knees ~302, ankles ~402), so the avatar matches it.
 * World axes: x = the way the figure faces, y = up, z = the figure's right. Angles in degrees.
 * Pure: no DOM. A frame is a list of SVG path strings with a tone each.
 */
export type V3 = [number, number, number];
export type V2 = [number, number];

export const BODY = {
  torso: 120, // hip-joint centre to shoulder-joint centre
  neck: 49, // shoulder line to head centre
  shoulder: 46, // shoulder joint out from the midline
  hipJoint: 20,
  upperArm: 54, forearm: 60, hand: 30,
  thigh: 90, shin: 100, foot: 32, heel: 8,
  head: { up: 30, fwd: 23, side: 21, ahead: 6 }
};
/** Ankle to the sole, standing. */
export const SOLE = 15;

/** Muscled limb outlines: [position along the bone 0..1, radius]. Bellies for biceps, forearms, quads, calves. */
const PROFILE = {
  upperArm: [[0, 12], [0.38, 13], [0.75, 10.5], [1, 8]],
  forearm: [[0, 9.5], [0.25, 10.8], [0.65, 8], [1, 6]],
  thigh: [[0, 18.5], [0.35, 18.5], [0.75, 14], [1, 11]],
  shin: [[0, 10.5], [0.28, 13], [0.65, 9], [1, 7]]
} satisfies Record<string, [number, number][]>;
const RAD = { hand: [6, 5.5], foot: [6.5, 5.5], neck: [12.5, 11], deltoid: 15 } as const;
/**
 * Torso cross-sections: [s along the spine (0 hip, 1 shoulders), half width, half depth, forward offset].
 * Broad chest and lats over a narrow waist; the back line (depth minus offset) stays flat for benches.
 */
const RINGS: [number, number, number, number][] = [
  [-0.13, 36, 22, -6], [0.04, 38, 24, -5], [0.3, 31, 19, 0], [0.58, 38, 23, 3.5], [0.8, 47, 26, 6], [0.97, 50, 21, 2.5], [1.1, 34, 15, -1.5]
];
/** Chest and ab lines on the front of the torso: [s, lateral fraction -1..1] polylines. */
const CREASES: [number, number][][] = [
  [[0.7, 0.04], [0.68, 0.34], [0.73, 0.62], [0.83, 0.8]],
  [[0.7, -0.04], [0.68, -0.34], [0.73, -0.62], [0.83, -0.8]],
  [[0.66, 0], [0.44, 0], [0.2, 0]],
  [[0.53, -0.3], [0.53, 0.3]],
  [[0.4, -0.28], [0.4, 0.28]]
];

/** Which body the animations draw. Bone lengths are shared, so every motion fits both. */
export type Figure = 'male' | 'female';
export interface Physique {
  body: typeof BODY;
  profile: typeof PROFILE;
  rad: { hand: readonly [number, number]; foot: readonly [number, number]; neck: readonly [number, number]; deltoid: number };
  rings: [number, number, number, number][];
  creases: [number, number][][];
  /** Bust, hair and bun. */
  female: boolean;
}
export const PHYSIQUES: Record<Figure, Physique> = {
  male: { body: BODY, profile: PROFILE, rad: RAD, rings: RINGS, creases: CREASES, female: false },
  female: {
    // narrower shoulders, wider hips, slimmer limbs; same bone lengths
    body: { ...BODY, shoulder: 40, hipJoint: 22, head: { up: 28, fwd: 22, side: 19.5, ahead: 6 } },
    profile: {
      upperArm: [[0, 9.5], [0.38, 9.8], [0.75, 8.2], [1, 6.6]],
      forearm: [[0, 7.6], [0.25, 8.2], [0.65, 6.4], [1, 5.1]],
      thigh: [[0, 19.5], [0.35, 18], [0.75, 13], [1, 9.8]],
      shin: [[0, 9], [0.3, 10.6], [0.65, 7.6], [1, 5.9]]
    },
    rad: { hand: [5.2, 4.8], foot: [5.8, 4.9], neck: [9.5, 8.5], deltoid: 11 },
    // a narrow waist over wider hips and glutes, and a bust; the back line still stays flat for benches
    rings: [[-0.13, 41, 25, -7], [0.04, 43, 26, -6.5], [0.3, 27, 17, 0], [0.55, 31, 20, 2.5], [0.72, 35, 25.5, 6.5], [0.86, 38, 23, 5], [0.97, 40, 18, 2], [1.1, 28, 13, -1.5]],
    // soft lines under the bust
    creases: [[[0.73, 0.06], [0.65, 0.22], [0.65, 0.46], [0.73, 0.64]], [[0.73, -0.06], [0.65, -0.22], [0.65, -0.46], [0.73, -0.64]]],
    female: true
  }
};

// ---------- vectors ----------
const rad = (d: number) => (d * Math.PI) / 180;
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, -1, 0]; };
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const mix = (a: V3, b: V3, p: number): V3 => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Direction in the sagittal plane: 0 = straight down, 90 = forward, 180 = up, -90 = back. */
export const sag = (a: number, out = 0): V3 => norm([Math.sin(rad(a)), -Math.cos(rad(a)), out]);
/** Direction in the frontal plane for the right side: 0 = down, 90 = straight out to the side. */
export const side = (a: number, fwd = 0): V3 => norm([fwd, -Math.cos(rad(a)), Math.sin(rad(a))]);
export const dir = (x: number, y: number, z: number): V3 => norm([x, y, z]);

// ---------- pose ----------
/** d1/d2: absolute bone directions. to: reach for a world point. body: reach for [s, forward, lateral] on the torso. */
export type Limb = { d1: V3; d2: V3 } | { to: V3; hint: V3 } | { body: V3; hint: V3 };

export interface Pose {
  hip: V3; // pelvis centre, between the hip joints
  pitch: number; // torso lean: 0 upright, + forward, -90 lying on the back (head toward -x), 90 face down
  curl?: number; // extra forward flexion of the upper spine (crunches)
  twist?: number; // upper torso rotation about the spine, + turns the chest toward the right
  head?: number; // head pitch relative to the torso, + chin down
  shrug?: number; // shoulders raised along the spine
  armR: Limb; armL?: Limb; // armL defaults to armR mirrored
  legR: Limb; legL?: Limb;
  handR?: V3; handL?: V3; // hand direction, defaults to straight on from the forearm
  footR?: V3; footL?: V3; // foot direction, defaults to square to the shin
}

export const mirror = (l: Limb): Limb => {
  const m = (v: V3): V3 => [v[0], v[1], -v[2]];
  if ('d1' in l) return { d1: m(l.d1), d2: m(l.d2) };
  if ('to' in l) return { to: m(l.to), hint: m(l.hint) };
  return { body: m(l.body), hint: m(l.hint) };
};

export interface Frame3 { p: V3; u: V3; f: V3; r: V3 }
export interface Arm { s: V3; e: V3; w: V3; h: V3 }
export interface Leg { h: V3; k: V3; a: V3; heel: V3; toe: V3 }
export interface Skeleton {
  rings: { c: V3; a: V3; b: V3 }[];
  spineTop: V3; neckTop: V3;
  head: { c: V3; u: V3; f: V3; r: V3 };
  arms: [Arm, Arm]; // right, left
  legs: [Leg, Leg];
  at: (s: number, fwd?: number, lat?: number) => V3; // point on the torso frame
  frame: (s: number) => Frame3;
  /** Point on the front surface of the torso at height s, lateral fraction q (-1..1), with its normal. */
  surf: (s: number, q: number) => { p: V3; n: V3 };
  phys: Physique;
}

function baseFrame(pitch: number, twist: number): Omit<Frame3, 'p'> {
  const a = rad(pitch), t = rad(twist);
  const u: V3 = [Math.sin(a), Math.cos(a), 0], f0: V3 = [Math.cos(a), -Math.sin(a), 0], r0: V3 = [0, 0, 1];
  const f = add(mul(f0, Math.cos(t)), mul(r0, Math.sin(t)));
  const r = sub(mul(r0, Math.cos(t)), mul(f0, Math.sin(t)));
  return { u, f, r };
}

/** Two-bone reach from `a` toward `t`, bending toward `hint`. Returns the middle and end joints. */
export function ik(a: V3, t: V3, l1: number, l2: number, hint: V3): [V3, V3] {
  const v = sub(t, a), d = len(v);
  const dv = d > 1e-6 ? mul(v, 1 / d) : ([0, -1, 0] as V3);
  const dc = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const cosA = (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  let hp = sub(hint, mul(dv, dot(hint, dv)));
  if (len(hp) < 1e-6) hp = Math.abs(dv[1]) < 0.9 ? cross(dv, [0, 1, 0]) : cross(dv, [1, 0, 0]);
  hp = norm(hp);
  return [add(a, mul(add(mul(dv, cosA), mul(hp, sinA)), l1)), add(a, mul(dv, dc))];
}

export function solve(pose: Pose, figure: Figure = 'male'): Skeleton {
  const phys = PHYSIQUES[figure], BODY = phys.body, RINGS = phys.rings;
  const T = BODY.torso, curl = pose.curl ?? 0, twist = pose.twist ?? 0;
  const angAt = (s: number) => pose.pitch + curl * sstep(0.25, 1, s);
  const twAt = (s: number) => twist * sstep(0.1, 1, s);
  const frame = (s: number): Frame3 => {
    const { u, f, r } = baseFrame(angAt(s), twAt(s));
    // integrate the spine from the hip
    let p = pose.hip;
    if (s <= 0) p = add(p, mul(baseFrame(angAt(0), 0).u, s * T));
    else {
      const n = Math.max(1, Math.ceil(s / 0.05)), ds = s / n;
      for (let i = 0; i < n; i++) p = add(p, mul(baseFrame(angAt((i + 0.5) * ds), 0).u, ds * T));
    }
    return { p, u, f, r };
  };
  const at = (s: number, fwd = 0, lat = 0) => { const fr = frame(s); return add(add(fr.p, mul(fr.f, fwd)), mul(fr.r, lat)); };
  const surf = (s: number, q: number) => {
    let i = 0;
    while (i < RINGS.length - 2 && RINGS[i + 1][0] < s) i++;
    const [s0, w0, d0, o0] = RINGS[i], [s1, w1, d1, o1] = RINGS[i + 1], t = clamp((s - s0) / (s1 - s0));
    const w = lerp(w0, w1, t), d = lerp(d0, d1, t), off = lerp(o0, o1, t), fr = frame(s), c = Math.sqrt(Math.max(0, 1 - q * q));
    return { p: add(add(fr.p, mul(fr.f, off + d * c)), mul(fr.r, w * q)), n: norm(add(mul(fr.f, c), mul(fr.r, q))) };
  };
  const rings = RINGS.map(([s, w, d, off]) => { const fr = frame(s); return { c: add(fr.p, mul(fr.f, off)), a: mul(fr.r, w), b: mul(fr.f, d) }; });
  const top = frame(1);
  const shrug = pose.shrug ?? 0;
  const hp = rad(pose.head ?? 0);
  const hu = add(mul(top.u, Math.cos(hp)), mul(top.f, Math.sin(hp)));
  const hf = sub(mul(top.f, Math.cos(hp)), mul(top.u, Math.sin(hp)));
  const head = { c: add(add(top.p, mul(hu, BODY.neck + shrug * 0.4)), mul(hf, BODY.head.ahead)), u: hu, f: hf, r: top.r };

  const resolve = (l: Limb, root: V3, l1: number, l2: number): [V3, V3] => {
    if ('d1' in l) { const m = add(root, mul(norm(l.d1), l1)); return [m, add(m, mul(norm(l.d2), l2))]; }
    const target = 'to' in l ? l.to : at(l.body[0], l.body[1], l.body[2]);
    return ik(root, target, l1, l2, l.hint);
  };
  const arm = (sgn: 1 | -1, spec: Limb, handDir?: V3): Arm => {
    const s = add(add(top.p, mul(top.r, sgn * BODY.shoulder)), mul(top.u, shrug - 4));
    const [e, w] = resolve(spec, s, BODY.upperArm, BODY.forearm);
    return { s, e, w, h: add(w, mul(handDir ? norm(handDir) : norm(sub(w, e)), BODY.hand)) };
  };
  const pelvis = baseFrame(pose.pitch, 0);
  const leg = (sgn: 1 | -1, spec: Limb, footDir?: V3): Leg => {
    const h = add(pose.hip, [0, 0, sgn * BODY.hipJoint]);
    const [k, a] = resolve(spec, h, BODY.thigh, BODY.shin);
    const sd = norm(sub(a, k));
    let fd = footDir ? norm(footDir) : sub(pelvis.f, mul(sd, dot(pelvis.f, sd)));
    if (len(fd) < 1e-6) fd = pelvis.f;
    fd = norm(fd);
    return { h, k, a, heel: add(add(a, mul(sd, 8)), mul(fd, -BODY.heel)), toe: add(add(a, mul(sd, 7)), mul(fd, BODY.foot)) };
  };
  return {
    rings, spineTop: top.p, neckTop: add(add(top.p, mul(hu, BODY.neck - BODY.head.up * 0.45)), mul(hf, BODY.head.ahead * 0.5)), head,
    arms: [arm(1, pose.armR, pose.handR), arm(-1, pose.armL ?? mirror(pose.armR), pose.handL ?? (pose.handR && ([pose.handR[0], pose.handR[1], -pose.handR[2]] as V3)))],
    legs: [leg(1, pose.legR, pose.footR), leg(-1, pose.legL ?? mirror(pose.legR), pose.footL ?? (pose.footR && ([pose.footR[0], pose.footR[1], -pose.footR[2]] as V3)))],
    at, frame, surf, phys
  };
}

// ---------- drawing ----------
export interface Camera { yaw: number; pitch: number }
export type Tone = 'body' | 'hair' | 'crease' | 'prop' | 'pad' | 'metal' | 'cable' | 'floor';
export interface Prim { d: string; tone: Tone; shade: number; depth: number; layer: number; w?: number }

const r2 = (n: number) => Math.round(n * 10) / 10;

/** Smooth closed path through 2D points (Catmull-Rom). */
function closedSpline(pts: V2[]): string {
  const n = pts.length;
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += `C${r2(p1[0] + (p2[0] - p0[0]) / 6)} ${r2(p1[1] + (p2[1] - p0[1]) / 6)} ${r2(p2[0] - (p3[0] - p1[0]) / 6)} ${r2(p2[1] - (p3[1] - p1[1]) / 6)} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return d + 'Z';
}
/** Smooth open path through 2D points. */
function openPath(pts: V2[]): string {
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += `C${r2(p1[0] + (p2[0] - p0[0]) / 6)} ${r2(p1[1] + (p2[1] - p0[1]) / 6)} ${r2(p2[0] - (p3[0] - p1[0]) / 6)} ${r2(p2[1] - (p3[1] - p1[1]) / 6)} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return d;
}
function hull(pts: V2[]): V2[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const crossZ = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: V2[] = [], upper: V2[] = [];
  for (const q of p) { while (lower.length >= 2 && crossZ(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && crossZ(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

export class Builder {
  prims: Prim[] = [];
  box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  private sx: V3; private sy: V3; readonly c: V3;
  constructor(cam: Camera) {
    const ty = rad(cam.yaw), tp = rad(cam.pitch);
    this.c = [Math.sin(ty) * Math.cos(tp), Math.sin(tp), Math.cos(ty) * Math.cos(tp)];
    this.sx = [Math.cos(ty), 0, -Math.sin(ty)];
    this.sy = [-Math.sin(ty) * Math.sin(tp), Math.cos(tp), -Math.cos(ty) * Math.sin(tp)];
  }
  p(v: V3): V2 { return [dot(v, this.sx), -dot(v, this.sy)]; }
  depth(v: V3) { return dot(v, this.c); }
  private grow(pts: V2[], pad = 0) {
    for (const [x, y] of pts) {
      this.box.x0 = Math.min(this.box.x0, x - pad); this.box.x1 = Math.max(this.box.x1, x + pad);
      this.box.y0 = Math.min(this.box.y0, y - pad); this.box.y1 = Math.max(this.box.y1, y + pad);
    }
  }
  private push(d: string, tone: Tone, depth: number, layer: number, shade = 0.5, w?: number) {
    this.prims.push({ d, tone, depth, layer, shade, w });
  }
  /** Tapered capsule between two points. */
  capsule(a: V3, b: V3, ra: number, rb: number, tone: Tone = 'body', o: { layer?: number; bias?: number; shade?: number } = {}) {
    const P = this.p(a), Q = this.p(b);
    const dx = Q[0] - P[0], dy = Q[1] - P[1], l = Math.hypot(dx, dy);
    const depth = (this.depth(a) + this.depth(b)) / 2 + (o.bias ?? 0);
    const shade = o.shade ?? depthShade(depth);
    this.grow([P, Q], Math.max(ra, rb));
    if (l < 0.5) {
      const r = Math.max(ra, rb);
      this.push(`M${r2(P[0] - r)} ${r2(P[1])}A${r} ${r} 0 1 0 ${r2(P[0] + r)} ${r2(P[1])}A${r} ${r} 0 1 0 ${r2(P[0] - r)} ${r2(P[1])}Z`, tone, depth, o.layer ?? 1, shade);
      return;
    }
    const ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
    const pt = (c: V2, r: number, kx: number, ky: number) => `${r2(c[0] + kx * r)} ${r2(c[1] + ky * r)}`;
    const d = `M${pt(P, ra, nx, ny)}L${pt(Q, rb, nx, ny)}A${r2(rb)} ${r2(rb)} 0 0 0 ${pt(Q, rb, ux, uy)}A${r2(rb)} ${r2(rb)} 0 0 0 ${pt(Q, rb, -nx, -ny)}` +
      `L${pt(P, ra, -nx, -ny)}A${r2(ra)} ${r2(ra)} 0 0 0 ${pt(P, ra, -ux, -uy)}A${r2(ra)} ${r2(ra)} 0 0 0 ${pt(P, ra, nx, ny)}Z`;
    this.push(d, tone, depth, o.layer ?? 1, shade);
  }
  /** Limb with a muscle-belly outline: `prof` gives the radius along the bone. */
  limb(a: V3, b: V3, prof: [number, number][], o: { bias?: number } = {}) {
    const P = this.p(a), Q = this.p(b);
    const dx = Q[0] - P[0], dy = Q[1] - P[1], l = Math.hypot(dx, dy);
    const r0 = prof[0][1], r1 = prof[prof.length - 1][1];
    if (l < 2) { this.capsule(a, b, Math.max(r0, r1), Math.max(r0, r1), 'body', o); return; }
    const ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
    const at = (t: number, r: number, sgn: number): V2 => [P[0] + dx * t + nx * r * sgn, P[1] + dy * t + ny * r * sgn];
    const pts: V2[] = [[P[0] - ux * r0 * 0.9, P[1] - uy * r0 * 0.9], ...prof.map(([t, r]) => at(t, r, 1)), [Q[0] + ux * r1 * 0.9, Q[1] + uy * r1 * 0.9], ...[...prof].reverse().map(([t, r]) => at(t, r, -1))];
    this.grow(pts);
    const depth = (this.depth(a) + this.depth(b)) / 2 + (o.bias ?? 0);
    this.push(closedSpline(pts), 'body', depth, 1, depthShade(depth));
  }
  /** Projected 2x2 shape matrix of an ellipse/ellipsoid with the given semi-axis vectors. */
  private sigma(axes: V3[]): [number, number, number] {
    let a = 0, b = 0, c = 0;
    for (const v of axes) { const [x, y] = this.p(v); a += x * x; b += x * y; c += y * y; }
    return [a, b, c];
  }
  private ellipsePts(center: V3, axes: V3[], n = 20): V2[] {
    const C = this.p(center), [a, b, c] = this.sigma(axes);
    const l11 = Math.sqrt(Math.max(a, 1e-6)), l21 = b / l11, l22 = Math.sqrt(Math.max(c - l21 * l21, 1e-6));
    return Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t);
      return [C[0] + l11 * x, C[1] + l21 * x + l22 * y] as V2;
    });
  }
  ellipsoid(center: V3, axes: V3[], tone: Tone = 'body', o: { layer?: number; bias?: number; shade?: number } = {}) {
    const pts = this.ellipsePts(center, axes);
    this.grow(pts);
    const depth = this.depth(center) + (o.bias ?? 0);
    this.push(closedSpline(pts), tone, depth, o.layer ?? 1, o.shade ?? depthShade(depth));
  }
  /** A flat disc (weight plate, pulley, roller end). */
  disc(center: V3, normal: V3, r: number, tone: Tone = 'metal', o: { layer?: number; bias?: number } = {}) {
    const n = norm(normal), a = norm(Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0])), b = cross(n, a);
    this.ellipsoid(center, [mul(a, r), mul(b, r)], tone, { layer: o.layer, bias: o.bias, shade: 0.5 });
  }
  /** Box from a to b (centre line), `half` wide across z, `thick` deep. Seats, benches, pads. */
  beam(a: V3, b: V3, half: number, thick: number, tone: Tone = 'prop', o: { layer?: number; bias?: number; across?: V3 } = {}) {
    const t = norm(sub(b, a)), z = o.across ?? ([0, 0, 1] as V3);
    let n = cross(t, z); if (len(n) < 1e-6) n = [0, 1, 0]; n = mul(norm(n), thick / 2);
    const zz = mul(norm(z), half);
    const corners: V3[] = [];
    for (const e of [a, b]) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) corners.push(add(add(e, mul(zz, s1)), mul(n, s2)));
    const pts = hull(corners.map(c => this.p(c)));
    this.grow(pts);
    const depth = this.depth(mix(a, b, 0.5)) + (o.bias ?? 0);
    this.push('M' + pts.map(q => `${r2(q[0])} ${r2(q[1])}`).join('L') + 'Z', tone, depth, o.layer ?? 0, 0.5);
  }
  /** Thin stroke: cables, the floor. */
  line(a: V3, b: V3, tone: Tone = 'cable', w = 1.6, o: { layer?: number; bias?: number } = {}) {
    const P = this.p(a), Q = this.p(b);
    this.grow([P, Q]);
    this.push(`M${r2(P[0])} ${r2(P[1])}L${r2(Q[0])} ${r2(Q[1])}`, tone, (this.depth(a) + this.depth(b)) / 2 + (o.bias ?? 0), o.layer ?? (tone === 'floor' ? 0 : 1), 0.5, w);
  }
  /** The figure itself. */
  figure(k: Skeleton) {
    const { body: BODY, profile: PROFILE, rad: RAD, creases: CREASES } = k.phys;
    // torso: envelope of the cross-section ellipses
    const C = k.rings.map(r => this.p(r.c));
    const left: V2[] = [], right: V2[] = [];
    const tip = (i: number, dirn: V2): V2 => {
      const [a, b, c] = this.sigma([k.rings[i].a, k.rings[i].b]);
      const sx = a * dirn[0] + b * dirn[1], sy = b * dirn[0] + c * dirn[1];
      const h = Math.sqrt(Math.max(dirn[0] * sx + dirn[1] * sy, 1e-6));
      return [C[i][0] + sx / h, C[i][1] + sy / h];
    };
    const tangent = (i: number): V2 => {
      const a = C[Math.max(0, i - 1)], b = C[Math.min(C.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
      return l > 1e-3 ? [dx / l, dy / l] : [0, -1];
    };
    k.rings.forEach((_, i) => { const t = tangent(i); left.push(tip(i, [-t[1], t[0]])); right.push(tip(i, [t[1], -t[0]])); });
    const tb = tangent(0), tt = tangent(C.length - 1);
    const pts = [tip(0, [-tb[0], -tb[1]]), ...left, tip(C.length - 1, tt), ...right.reverse()];
    this.grow(pts);
    const torsoDepth = this.depth(k.rings[3].c);
    this.push(closedSpline(pts), 'body', torsoDepth, 1, 0.62);
    // chest and ab lines, where the front of the torso faces the camera
    for (const line of CREASES) {
      const sp = line.map(([s, q]) => k.surf(s, q));
      if (sp.some(x => dot(x.n, this.c) < 0.12)) continue;
      const pp = sp.map(x => this.p(x.p));
      this.push(openPath(pp), 'crease', torsoDepth + 0.2, 1, 0.5, 1.5);
    }

    this.capsule(k.spineTop, k.neckTop, RAD.neck[0], RAD.neck[1], 'body', { bias: -1, shade: 0.6 });
    const h = k.head;
    this.ellipsoid(h.c, [mul(h.u, BODY.head.up), mul(h.f, BODY.head.fwd), mul(h.r, BODY.head.side)], 'body', { bias: 2, shade: 0.72 });
    if (k.phys.female) {
      // hair: a cap set back on the head, so the face shows in front and it covers the head from behind; a high bun
      const H = BODY.head;
      this.ellipsoid(add(add(h.c, mul(h.u, 4.5)), mul(h.f, -3.5)), [mul(h.u, H.up * 1.06), mul(h.f, H.fwd), mul(h.r, H.side * 1.22)], 'hair', { bias: 1.5, shade: 0.5 });
      this.ellipsoid(add(add(h.c, mul(h.u, H.up * 0.95)), mul(h.f, -H.fwd * 0.6)), [mul(h.u, 9.5), mul(h.f, 9.5), mul(h.r, 9.5)], 'hair', { bias: 1.4, shade: 0.5 });
    }
    // small nose, so the facing direction reads in side views (skipped face-on, where it reads as a blot)
    const F = BODY.head.fwd;
    if (dot(h.f, this.c) < 0.7) this.capsule(add(h.c, mul(h.f, F * 0.78)), add(h.c, add(mul(h.f, F * 0.98), mul(h.u, -4))), 4, 3.2, 'body', { bias: 2.5, shade: 0.72 });

    for (const a of k.arms) {
      this.limb(a.s, a.e, PROFILE.upperArm, { bias: 4 });
      this.limb(a.e, a.w, PROFILE.forearm, { bias: 4.5 });
      this.capsule(a.w, a.h, RAD.hand[0], RAD.hand[1], 'body', { bias: 5 });
      // deltoid cap over the top of the arm
      const ad = norm(sub(a.e, a.s)), p1 = norm(Math.abs(ad[1]) < 0.9 ? cross(ad, [0, 1, 0]) : cross(ad, [1, 0, 0])), p2 = cross(ad, p1);
      this.ellipsoid(add(add(a.s, mul(ad, 7)), mul(norm(sub(a.s, k.spineTop)), 2)), [mul(ad, RAD.deltoid + 3), mul(p1, RAD.deltoid - 1), mul(p2, RAD.deltoid - 1)], 'body', { bias: 4.2, shade: depthShade(this.depth(a.s) + 4.2) });
    }
    for (const l of k.legs) {
      this.limb(l.h, l.k, PROFILE.thigh, { bias: 3 });
      this.limb(l.k, l.a, PROFILE.shin, { bias: 3.5 });
      this.capsule(l.heel, l.toe, RAD.foot[0], RAD.foot[1], 'body', { bias: 3.8 });
    }
  }
  /** Paint order: back props, then everything else far to near. */
  sorted(): Prim[] {
    return [...this.prims].sort((a, b) => a.layer - b.layer || a.depth - b.depth);
  }
}

/** Near parts brighter, far parts darker: 0..1. */
export const depthShade = (depth: number) => clamp(0.55 + depth / 150);
