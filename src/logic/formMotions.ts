/**
 * Form animations: one looping motion per movement pattern, and which exercise uses which.
 * Each motion is a pose function of the rep phase (0 = start, 1 = end of the movement) plus
 * the equipment drawn around the figure. Rig and drawing live in ./rig.
 */
import type { Exercise } from '../types';
import {
  type Figure, add, Builder, clamp, cross, dir, lerp, mix, mul, norm, sag, side, solve, sstep, sub,
  type Arm, type Camera, type Limb, type Pose, type Skeleton, type V3
} from './rig';

export interface Motion {
  cam: Camera;
  /** Seconds per rep or per cycle. */
  period: number;
  /** Continuous cycles (running, cycling): pose gets the raw cycle time. Otherwise a there-and-back rep. */
  cycle?: boolean;
  pose: (p: number) => Pose;
  props?: (k: Skeleton, b: Builder, p: number) => void;
}

/** There and back with short holds at each end: 0 -> 1 -> 0 over one period. */
export function repPhase(t: number): number {
  const x = t - Math.floor(t);
  if (x < 0.08) return 0;
  if (x < 0.45) return sstep(0.08, 0.45, x);
  if (x < 0.55) return 1;
  return 1 - sstep(0.55, 0.95, x);
}

const rad = (d: number) => (d * Math.PI) / 180;
const O: V3 = [0, 0, 0];
const Q: Camera = { yaw: 32, pitch: 8 };
const FRONT: Camera = { yaw: 64, pitch: 8 };
/** Right shoulder joint for a hip position and torso lean (no curl). */
const SH = (hip: V3, pitch: number): V3 => [hip[0] + 116 * Math.sin(rad(pitch)), hip[1] + 116 * Math.cos(rad(pitch)), 46];
const at = (base: V3, x: number, y: number, z: number): V3 => [base[0] + x, base[1] + y, z];
const reach = (to: V3, hint: V3): Limb => ({ to, hint });
const bones = (d1: V3, d2: V3 = d1): Limb => ({ d1, d2 });

const STAND = { legR: bones(dir(0, -1, 0.07), dir(0.01, -1, 0.04)) };
const SEAT = { legR: bones(dir(1, -0.07, 0.13), dir(0.1, -1, 0.02)) };
const HANG = bones(dir(0.02, -1, 0.13), dir(0.04, -1, 0.1));

// ---------- equipment ----------
const grip = (a: Arm): V3 => mix(a.w, a.h, 0.4);
const between = (k: Skeleton): V3 => mix(grip(k.arms[0]), grip(k.arms[1]), 0.5);
const lowest = (k: Skeleton) => Math.min(...k.legs.flatMap(l => [l.heel[1], l.toe[1]])) - 6;

/** Ground shadow: a flat disc on the floor plane. */
function floor(b: Builder, y: number, x0 = -150, x1 = 190) {
  b.ellipsoid([(x0 + x1) / 2, y, 0], [[(x1 - x0) / 2, 0, 0], [0, 0, 90]], 'floor', { layer: -1, shade: 0.5 });
}
function seat(b: Builder, fy: number, x0 = -36, x1 = 66, top = -20) {
  b.beam([x0, top - 6, 0], [x1, top - 6, 0], 30, 12);
  b.beam([12, top - 12, 0], [12, fy, 0], 6, 10);
  floor(b, fy);
}
function backrest(b: Builder, hip: V3, pitch: number, s0 = -0.05, s1 = 1.12, behind = 33) {
  const u: V3 = [Math.sin(rad(pitch)), Math.cos(rad(pitch)), 0], f: V3 = [Math.cos(rad(pitch)), -Math.sin(rad(pitch)), 0];
  b.beam(add(add(hip, mul(u, s0 * 120)), mul(f, -behind)), add(add(hip, mul(u, s1 * 120)), mul(f, -behind)), 26, 11);
}
function bench(b: Builder, x0: number, x1: number, top: number, fy: number, half = 20) {
  b.beam([x0, top - 6, 0], [x1, top - 6, 0], half, 12);
  for (const x of [x0 + 24, x1 - 24]) b.beam([x, top - 12, 0], [x, fy, 0], 5, 9);
  floor(b, fy);
}
function dumbbell(b: Builder, a: Arm, axis: V3 = [0, 0, 1]) {
  const c = grip(a), ax = norm(axis);
  b.capsule(add(c, mul(ax, -12)), add(c, mul(ax, 12)), 3, 3, 'metal', { bias: -1 });
  for (const s of [-1, 1]) b.capsule(add(c, mul(ax, s * 12)), add(c, mul(ax, s * 21)), 10, 10, 'metal', { bias: s * 2 });
}
function dumbbells(b: Builder, k: Skeleton, axis: V3 = [0, 0, 1]) {
  dumbbell(b, k.arms[0], axis);
  dumbbell(b, k.arms[1], [axis[0], axis[1], -axis[2]]);
}
function barbell(b: Builder, k: Skeleton, half = 112, plate = 30) {
  const c = between(k), ax = norm(sub(grip(k.arms[0]), grip(k.arms[1])));
  b.capsule(add(c, mul(ax, -half)), add(c, mul(ax, half)), 3.2, 3.2, 'metal', { bias: -1 });
  for (const s of [-1, 1]) for (const o of [half - 22, half - 30]) b.disc(add(c, mul(ax, s * o)), ax, plate, 'metal', { bias: s * 30 });
}
/** The bends of an EZ bar: [distance from the middle, offset]. */
const EZ: [number, number][] = [[-76, 0], [-47, 0], [-37, 8], [-13, -4], [13, -4], [37, 8], [47, 0], [76, 0]];
function ezbar(b: Builder, k: Skeleton) {
  const c = between(k), ax = norm(sub(grip(k.arms[0]), grip(k.arms[1]))), a = k.arms[0], palm = norm(cross(ax, norm(sub(a.w, a.e))));
  const pts = EZ.map(([s, o]) => add(add(c, mul(ax, s)), mul(palm, o)));
  for (let i = 1; i < pts.length; i++) b.capsule(pts[i - 1], pts[i], 3.2, 3.2, 'metal', { bias: -1 });
  for (const s of [-1, 1]) for (const o of [54, 62]) b.disc(add(c, mul(ax, s * o)), ax, 18, 'metal', { bias: s * 30 });
}
/** Forearms angled in, so both hands hold the bar inside its plates. */
const EZ_IN = -0.24;
/** Rope attachment: both hands to one point, then up or down the cable. */
function rope(b: Builder, k: Skeleton, c: V3, pulley: V3) {
  for (const a of k.arms) b.line(grip(a), c, 'cable', 3);
  cable(b, c, pulley);
}
function handle(b: Builder, a: Arm, axis: V3 = [0, 1, 0]) {
  const c = grip(a), ax = norm(axis);
  b.capsule(add(c, mul(ax, -10)), add(c, mul(ax, 10)), 3.4, 3.4, 'metal', { bias: -1 });
}
function cable(b: Builder, from: V3, pulley: V3) {
  b.line(from, pulley, 'cable', 1.6);
  b.disc(pulley, [0, 0, 1], 7, 'metal');
}
function bar(b: Builder, c: V3, half: number, axis: V3 = [0, 0, 1]) {
  b.capsule(add(c, mul(axis, -half)), add(c, mul(axis, half)), 3.2, 3.2, 'metal', { bias: -1 });
}
function roller(b: Builder, c: V3, r = 9, half = 30) {
  b.capsule(add(c, [0, 0, -half]), add(c, [0, 0, half]), r, r, 'pad');
}
/** Pad on the posterior (+1) or anterior (-1) side of the lower shin. */
function shinPad(b: Builder, k: Skeleton, sideSign: 1 | -1) {
  const l = k.legs[0], s = norm(sub(l.a, l.k)), post: V3 = [s[1] * sideSign, -s[0] * sideSign, 0];
  const c = add(add(l.a, mul(s, -14)), mul(post, 17));
  roller(b, [c[0], c[1], 0], 9, 34);
}
const bodyFloor = (b: Builder, k: Skeleton) => floor(b, lowest(k));

// ---------- motions ----------
const seatedPress = (pitch: number, from: V3, to: V3, kind: 'machine' | 'dumbbell' = 'machine', cam: Camera = Q): Motion => ({
  cam, period: 3,
  pose: p => {
    const S = SH(O, pitch);
    return { hip: O, pitch, ...SEAT, armR: reach(add(S, mix(from, to, p)), [-0.45, -0.75, 0.6]) };
  },
  props: (k, b) => {
    seat(b, lowest(k)); backrest(b, O, pitch);
    if (kind === 'dumbbell') dumbbells(b, k); else for (const a of k.arms) handle(b, a);
  }
});

function lying(hands: (p: number) => V3, hint: V3 = [0, -1, 0.6]): (p: number) => Pose {
  return p => ({ hip: O, pitch: -90, armR: reach(hands(p), hint), legR: reach([62, -82, 34], [0.6, 1, 0.1]) });
}
/** Torso lean on the rest day lounger. */
const LOUNGE = -52;
const flatBench = (k: Skeleton, b: Builder) => bench(b, -198, 26, -21, lowest(k));

const plank = (beta: number) => {
  const u: V3 = [Math.cos(rad(beta)), Math.sin(rad(beta)), 0];
  const ankle: V3 = [-150, -170, 0];
  const hip = add(ankle, mul(u, 190));
  return { u, hip, S: add(add(hip, mul(u, 116)), [0, 0, 46]) };
};
const PUSH_TOP = plank(15.5);

const standCurl = (props: (k: Skeleton, b: Builder) => void, upper: V3 = dir(0.05, -1, 0.12), out = 0.1): Motion => ({
  cam: Q, period: 2.8,
  pose: p => ({ hip: O, pitch: 2, ...STAND, armR: bones(upper, sag(lerp(8, 142, p), out)) }),
  props: (k, b) => { props(k, b); bodyFloor(b, k); }
});

const squat = (o: { ankleX: number; hip1: V3; pitch: [number, number]; arms: (p: number) => Limb; props: (k: Skeleton, b: Builder) => void; cam?: Camera }): Motion => ({
  cam: o.cam ?? Q, period: 3.2,
  pose: p => ({
    hip: mix(O, o.hip1, p), pitch: lerp(o.pitch[0], o.pitch[1], p),
    legR: reach([o.ankleX, -188, 30], [1, 0, 0.35]), armR: o.arms(p)
  }),
  props: (k, b) => { o.props(k, b); bodyFloor(b, k); }
});

function runPose(t: number, o: { swing: number; lift: number; arm: number; elbow: number; pitch: number; bob: number }): Pose {
  const leg = (ph: number): Limb => {
    const th = 6 + o.swing * Math.sin(ph);
    const flex = 10 + o.lift * clamp(0.5 + 0.6 * Math.sin(ph - 2.0));
    return bones(sag(th, 0.07), sag(th - flex, 0.04));
  };
  const arm = (ph: number): Limb => { const a = -o.arm * Math.sin(ph); return bones(sag(a, 0.12), sag(a + o.elbow, 0.08)); };
  const ph = t * Math.PI * 2;
  return { hip: [0, o.bob * Math.cos(2 * ph), 0], pitch: o.pitch, legR: leg(ph), legL: { ...mirror3(leg(ph + Math.PI)) }, armR: arm(ph), armL: mirror3(arm(ph + Math.PI)) };
}
function mirror3(l: Limb): Limb {
  const m = (v: V3): V3 => [v[0], v[1], -v[2]];
  return 'd1' in l ? { d1: m(l.d1), d2: m(l.d2) } : 'to' in l ? { to: m(l.to), hint: m(l.hint) } : { body: m(l.body), hint: m(l.hint) };
}
function treadmill(b: Builder, y: number, tilt = 0) {
  const t = Math.tan(rad(tilt));
  b.beam([-125, y - 5 - 125 * t, 0], [135, y - 5 + 135 * t, 0], 34, 10);
  b.capsule([135, y + 135 * t, 30], [150, 40, 30], 3, 3, 'metal');
  b.capsule([135, y + 135 * t, -30], [150, 40, -30], 3, 3, 'metal');
  b.beam([140, 40, 0], [158, 52, 0], 30, 10, 'pad');
}

export const MOTIONS = {
  machine_press: seatedPress(-12, [28, -16, -6], [104, -10, -22]),
  incline_machine_press: seatedPress(-18, [30, -12, -6], [74, 72, -20]),
  decline_press: seatedPress(-10, [30, -22, -6], [92, -50, -18]),

  bench_press: {
    cam: Q, period: 3,
    pose: lying(p => mix([-102, 34, 64], [-114, 108, 64], p)),
    props: (k, b) => { flatBench(k, b); barbell(b, k); }
  },
  close_grip_bench: {
    cam: Q, period: 3,
    pose: lying(p => mix([-84, 30, 30], [-110, 108, 30], p), [0.8, -1, 0.15]),
    props: (k, b) => { flatBench(k, b); ezbar(b, k); }
  },
  db_bench_press: {
    cam: Q, period: 3,
    pose: lying(p => mix([-104, 30, 76], [-114, 106, 42], p)),
    props: (k, b) => { flatBench(k, b); dumbbells(b, k); }
  },
  incline_db_press: inclinePress([18, 22, 72], [6, 106, 42], (k, b) => dumbbells(b, k)),
  incline_barbell_press: inclinePress([18, 22, 64], [6, 106, 64], (k, b) => barbell(b, k)),
  pec_dec: {
    cam: { yaw: 55, pitch: 22 }, period: 3,
    pose: p => { const S = SH(O, -6); return { hip: O, pitch: -6, ...SEAT, armR: reach(mix(at(S, 22, -6, 128), at(S, 92, -6, 14), p), [-0.2, -0.5, 0.5]) }; },
    props: (k, b) => {
      seat(b, lowest(k)); backrest(b, O, -6);
      for (const [i, a] of k.arms.entries()) { handle(b, a); b.capsule(grip(a), [-14, 176, i ? -56 : 56], 3, 3, 'metal', { bias: -2 }); }
    }
  },
  cable_fly_high: {
    cam: { yaw: 48, pitch: 8 }, period: 3,
    pose: p => { const S = SH(O, 10); return { hip: O, pitch: 10, ...STAND, armR: reach(mix(at(S, 20, 50, 118), at(S, 74, -62, 10), p), [-0.2, -0.5, 0.6]) }; },
    props: (k, b) => { const S = SH(O, 10); for (const [i, a] of k.arms.entries()) cable(b, grip(a), at(S, -30, 115, i ? -180 : 180)); bodyFloor(b, k); }
  },
  cable_fly_low: {
    cam: { yaw: 48, pitch: 8 }, period: 3,
    pose: p => { const S = SH(O, 4); return { hip: O, pitch: 4, ...STAND, armR: reach(mix(at(S, 18, -88, 96), at(S, 80, 22, 12), p), [-0.2, -0.6, 0.6]) }; },
    props: (k, b) => { const S = SH(O, 4); for (const [i, a] of k.arms.entries()) cable(b, grip(a), at(S, -30, -300, i ? -175 : 175)); bodyFloor(b, k); }
  },
  /** Not an exercise: the rest day graphic. Lying back on a lounger, hands behind the head, one foot swaying. */
  lounge: {
    cam: { yaw: 32, pitch: 14 }, period: 4,
    pose: p => {
      const u: V3 = [Math.sin(rad(LOUNGE)), Math.cos(rad(LOUNGE)), 0], f: V3 = [Math.cos(rad(LOUNGE)), -Math.sin(rad(LOUNGE)), 0];
      const nape = add(add(mul(u, 164), mul(f, -4)), [0, 0, 16]);
      return {
        hip: O, pitch: LOUNGE, head: 8, armR: reach(nape, [-0.35, 0.5, 1]), handR: dir(-0.3, 0.2, -1),
        legR: bones(dir(1, -0.06, 0.06), dir(1, -0.03, -0.02)), footR: dir(0.25 + 0.3 * p, 1, 0.25),
        legL: bones(dir(0.72, 0.72, -0.1), dir(0.42, -1, -0.02)), footL: dir(1, -0.1, 0)
      };
    },
    props: (_, b) => {
      backrest(b, O, LOUNGE, -0.02, 1.5, 30);
      b.beam([-14, -30, 0], [214, -30, 0], 36, 12, 'pad', { layer: 0, bias: -60 });
      for (const x of [-4, 196]) b.beam([x, -36, 0], [x, -84, 0], 28, 8);
      floor(b, -84, -180, 250);
    }
  },
  db_fly: {
    cam: { yaw: 50, pitch: 26 }, period: 3,
    pose: lying(p => { const a = rad(lerp(4, 101, p)); return [-108, 106 * Math.sin(a), 46 + 106 * Math.cos(a)]; }, [0, -1, 0.2]),
    props: (k, b) => { flatBench(k, b); dumbbells(b, k, [1, 0, 0]); }
  },
  cable_fly: {
    cam: { yaw: 48, pitch: 12 }, period: 3,
    pose: p => { const S = SH(O, 6), a = rad(lerp(6, 108, p)); return { hip: O, pitch: 6, ...STAND, armR: reach(at(S, 106 * Math.sin(a), -6, 46 + 106 * Math.cos(a)), [-0.3, -0.5, 0.6]) }; },
    props: (k, b) => { const S = SH(O, 6); for (const [i, a] of k.arms.entries()) { handle(b, a); cable(b, grip(a), at(S, -40, 10, i ? -190 : 190)); } bodyFloor(b, k); }
  },
  push_up: {
    cam: Q, period: 2.6,
    pose: p => {
      const { u, hip } = plank(lerp(15.5, 4, p));
      const back = add(mul(u, -1), [0, 0, 0.02]);
      return {
        hip, pitch: 90 - lerp(15.5, 4, p), head: -10, legR: bones(back),
        footR: dir(0.25, -1, 0), armR: reach([PUSH_TOP.S[0] + 4, -195, 60], [-1, 0.3, 0.7]), handR: dir(1, -0.08, 0.1)
      };
    },
    props: (k, b) => bodyFloor(b, k)
  },
  lat_pulldown: {
    cam: { yaw: 62, pitch: 6 }, period: 3,
    pose: p => { const S = SH(O, -10); return { hip: O, pitch: -10, ...SEAT, armR: reach(mix(at(S, 18, 104, 78), at(S, 22, 4, 74), p), [-0.1, -1, 0.7]) }; },
    props: (k, b) => {
      const c = between(k), S = SH(O, -10);
      bar(b, c, 104); cable(b, c, at(S, 18, 240, 0));
      seat(b, lowest(k)); roller(b, [70, 20, 0], 9, 44);
    }
  },
  lat_pulldown_machine: {
    cam: { yaw: 62, pitch: 6 }, period: 3,
    pose: p => { const S = SH(O, -6); return { hip: O, pitch: -6, ...SEAT, armR: reach(mix(at(S, 18, 104, 66), at(S, 20, -2, 72), p), [-0.1, -1, 0.7]) }; },
    props: (k, b) => {
      const S = SH(O, -6);
      for (const [i, a] of k.arms.entries()) { const s = i ? -1 : 1; handle(b, a, [1, 0, 0]); b.capsule(grip(a), at(S, -46, 96, s * 96), 3.4, 3.4, 'metal', { bias: -20 }); }
      b.capsule(at(S, -46, 96, -96), at(S, -46, 96, 96), 4, 4, 'metal', { bias: -60 });
      seat(b, lowest(k)); backrest(b, O, -6); roller(b, [70, 20, 0], 9, 44);
    }
  },
  pull_up: {
    cam: { yaw: 55, pitch: 4 }, period: 3,
    pose: p => ({ hip: [0, lerp(0, 72, p), 0], pitch: 0, armR: reach([12, 228, 64], [0, -1, 0.8]), legR: bones(dir(0.1, -1, 0.06), dir(-0.55, -1, 0)), footR: dir(-0.5, -1, 0) }),
    props: (k, b) => bar(b, [12, 236, 0], 110)
  },
  assisted_pull_up: {
    cam: { yaw: 55, pitch: 4 }, period: 3,
    pose: p => ({ hip: [0, lerp(0, 72, p), 0], pitch: 0, armR: reach([12, 228, 64], [0, -1, 0.8]), legR: bones(dir(0.15, -1, 0.06), dir(-1, -0.15, 0)), footR: dir(-1, -0.3, 0) }),
    props: (k, b) => {
      bar(b, [12, 236, 0], 110);
      const hy = k.legs[0].k[1] - 12; b.beam([-110, hy - 6, 0], [24, hy - 6, 0], 30, 10, 'pad');
      b.beam([-40, hy - 12, 0], [-40, -170, 0], 6, 10); floor(b, -170);
    }
  },
  straight_arm_pulldown: {
    cam: Q, period: 3,
    pose: p => { const a = lerp(138, 6, p); return { hip: O, pitch: 22, legR: bones(dir(0.12, -1, 0.07), dir(-0.08, -1, 0.04)), armR: bones(sag(a, 0.12)) }; },
    props: (k, b) => { const c = between(k); bar(b, c, 40); cable(b, c, [190, 250, 0]); bodyFloor(b, k); }
  },
  machine_row: rowMachine(4, 34, 44, false),
  machine_row_wide: rowMachine(4, 26, 64, false),
  chest_supported_row: rowMachine(28, 36, 46, true),
  cable_row: {
    cam: Q, period: 3,
    pose: p => {
      const pitch = lerp(16, -6, p), S = SH(O, pitch);
      return { hip: O, pitch, legR: reach([152, -52, 18], [0.2, 1, 0.2]), footR: dir(0.4, 0.9, 0), armR: reach(mix(at(S, 106, -34, 12), at(S, 26, -62, 16), p), [-1, -0.4, 0.35]) };
    },
    props: (k, b) => {
      const c = between(k);
      for (const a of k.arms) handle(b, a);
      cable(b, c, [262, -8, 0]); b.beam([164, -88, 0], [184, -8, 0], 40, 8); bench(b, -52, 84, -20, -112, 22);
    }
  },
  chest_supported_row_db: {
    cam: { yaw: 28, pitch: 12 }, period: 2.8,
    pose: p => { const S = SH(O, 56); return { ...PRONE, armR: reach(mix(at(S, 4, -106, 46), at(S, -34, -24, 62), p), [-1, 0.5, 0.35]) }; },
    props: (k, b) => { pronePad(b, lowest(k)); dumbbells(b, k, [1, 0, 0]); }
  },
  spider_curl: {
    cam: { yaw: 28, pitch: 12 }, period: 2.8,
    pose: p => ({ ...PRONE, armR: bones(dir(0.03, -1, 0), sag(lerp(6, 138, p), EZ_IN)) }),
    props: (k, b) => { pronePad(b, lowest(k)); ezbar(b, k); }
  },
  cable_row_single: {
    cam: Q, period: 3,
    pose: p => {
      const S = SH(O, 4);
      return { hip: O, pitch: lerp(8, -2, p), twist: lerp(-8, 10, p), ...SEAT, armR: reach(mix(at(S, 108, -30, 28), at(S, 18, -42, 46), p), [-1, -0.5, 0.3]), armL: reach([62, 16, -34], [-0.5, -1, -0.2]) };
    },
    props: (k, b) => { const S = SH(O, 4); handle(b, k.arms[0]); cable(b, grip(k.arms[0]), at(S, 240, -40, 46)); seat(b, lowest(k)); }
  },
  db_row: {
    cam: { yaw: 28, pitch: 12 }, period: 2.8,
    pose: p => {
      const S = SH(O, 78);
      return {
        hip: O, pitch: 78, head: -20,
        armR: reach(mix(at(S, 4, -106, 50), at(S, -28, -18, 44), p), [-1, 0.6, 0.15]),
        armL: bones(dir(0.12, -1, -0.05)), handL: dir(1, -0.15, 0),
        legR: bones(dir(0.12, -1, 0.15), dir(0.02, -1, 0.05)),
        legL: bones(dir(0, -1, -0.02), dir(-1, -0.03, 0)), footL: dir(-1, -0.25, 0)
      };
    },
    props: (k, b) => { dumbbell(b, k.arms[0]); bench(b, -150, 150, -100, lowest(k), 22); }
  },
  machine_shoulder_press: shoulderPress('machine'),
  db_shoulder_press: shoulderPress('dumbbell'),
  overhead_press: {
    cam: { yaw: 38, pitch: 6 }, period: 3,
    pose: p => { const S = SH(O, 0); return { hip: O, pitch: 0, head: lerp(-8, 0, p), ...STAND, armR: reach(mix(at(S, 22, 4, 58), at(S, 4, 108, 58), p), [0.4, -1, 0.6]) }; },
    props: (k, b) => { barbell(b, k); bodyFloor(b, k); }
  },
  lateral_raise: {
    cam: { yaw: 70, pitch: 8 }, period: 2.8,
    pose: p => { const a = lerp(10, 86, p); return { hip: O, pitch: 4, ...STAND, armR: bones(side(a, 0.14), side(a - 14, 0.3)) }; },
    props: (k, b) => { dumbbells(b, k, [1, 0, 0]); bodyFloor(b, k); }
  },
  cable_lateral_raise: {
    cam: { yaw: 70, pitch: 8 }, period: 2.8,
    pose: p => { const a = lerp(14, 86, p); return { hip: O, pitch: 2, ...STAND, armR: bones(side(a, 0.12), side(a - 12, 0.25)), armL: reach([10, 40, -116], [0, -1, -0.5]) }; },
    props: (k, b) => { handle(b, k.arms[0], [1, 0, 0]); cable(b, grip(k.arms[0]), [10, -190, -90]); bodyFloor(b, k); }
  },
  lateral_raise_machine: {
    cam: { yaw: 68, pitch: 10 }, period: 2.8,
    pose: p => { const a = lerp(12, 88, p); return { hip: O, pitch: -4, ...SEAT, armR: bones(side(a, 0.1), dir(1, -0.1, 0.05)) }; },
    props: (k, b) => {
      seat(b, lowest(k)); backrest(b, O, -4);
      for (const [i, a] of k.arms.entries()) {
        // the pad rides on the outside of the elbow, on a lever that turns about the shoulder
        const s = i ? -1 : 1, d = norm(sub(a.e, a.s)), out: V3 = [0, d[2] * s, -d[1] * s];
        const c = add(a.e, mul(out, 17)), pivot: V3 = [a.s[0] - 44, a.s[1], a.s[2]];
        b.capsule(add(c, [-16, 0, 0]), add(c, [30, 0, 0]), 9, 9, 'pad', { bias: 8 });
        b.capsule(add(c, [-16, 0, 0]), [pivot[0], c[1], c[2]], 3.4, 3.4, 'metal', { bias: -10 });
        b.capsule([pivot[0], c[1], c[2]], pivot, 3.4, 3.4, 'metal', { bias: -20 });
        handle(b, a, [0, 1, 0]);
      }
    }
  },
  rear_delt_fly_db: {
    cam: { yaw: 62, pitch: 14 }, period: 2.8,
    pose: p => ({ hip: O, pitch: 74, head: -20, legR: bones(dir(0.2, -1, 0.1), dir(-0.16, -1, 0.04)), armR: bones(side(lerp(6, 84, p), 0.05), side(lerp(-4, 74, p), 0.18)) }),
    props: (k, b) => { dumbbells(b, k, [1, 0, 0]); bodyFloor(b, k); }
  },
  rear_delt_fly_cable: {
    cam: { yaw: 50, pitch: 14 }, period: 3,
    pose: p => { const S = SH(O, 0), a = rad(lerp(118, 4, p)); return { hip: O, pitch: 0, ...STAND, armR: reach(at(S, 104 * Math.sin(a), 2 + 6 * p, 46 + 104 * Math.cos(a)), [-0.2, -0.6, 0.5]) }; },
    props: (k, b) => { const S = SH(O, 0); for (const [i, a] of k.arms.entries()) { handle(b, a); cable(b, grip(a), at(S, 120, 14, i ? 170 : -170)); } bodyFloor(b, k); }
  },
  rear_delt_fly: {
    cam: { yaw: 58, pitch: 24 }, period: 3,
    pose: p => { const S = SH(O, 8); return { hip: O, pitch: 8, ...SEAT, armR: reach(mix(at(S, 92, -4, 16), at(S, 18, -4, 140), p), [-0.2, -0.5, 0.6]) }; },
    props: (k, b) => {
      const S = SH(O, 8); seat(b, lowest(k));
      b.beam(at(S, 36, -86, 0), at(S, 34, -8, 0), 22, 11, 'pad');
      for (const a of k.arms) handle(b, a);
    }
  },
  face_pull: {
    cam: { yaw: 38, pitch: 6 }, period: 2.8,
    pose: p => { const S = SH(O, -4); return { hip: O, pitch: -4, ...STAND, armR: reach(mix(at(S, 106, 14, 12), at(S, 16, 36, 70), p), mix([-0.1, 0.3, 1], [-0.4, 0.6, 1], p)) }; },
    props: (k, b) => {
      const S = SH(O, -4), c = add(between(k), [14, 0, 0]);
      for (const a of k.arms) b.line(grip(a), c, 'cable', 3);
      cable(b, c, at(S, 250, 20, 0)); bodyFloor(b, k);
    }
  },
  front_raise: {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: 2, ...STAND, armR: bones(sag(lerp(8, 92, p), 0.15)) }),
    props: (k, b) => { dumbbells(b, k); bodyFloor(b, k); }
  },
  front_raise_ez: {
    cam: Q, period: 2.8,
    pose: p => { const a = lerp(12, 90, p); return { hip: O, pitch: 2, ...STAND, armR: bones(sag(a, 0), sag(a, EZ_IN)) }; },
    props: (k, b) => { ezbar(b, k); bodyFloor(b, k); }
  },
  upright_row: {
    cam: { yaw: 52, pitch: 6 }, period: 2.8,
    pose: p => { const S = SH(O, 0); return { hip: O, pitch: 0, ...STAND, armR: reach(mix(at(S, 24, -106, 28), at(S, 26, -18, 26), p), mix([0, 0, 1], [0, 0.9, 1], p)), handR: dir(0.15, -1, 0) }; },
    props: (k, b) => { ezbar(b, k); bodyFloor(b, k); }
  },
  front_raise_cable: {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: 4, ...STAND, armR: bones(sag(lerp(10, 90, p), 0), sag(lerp(10, 90, p), -0.18)) }),
    props: (k, b) => { const c = between(k); bar(b, c, 28); cable(b, c, [-150, -196, 0]); bodyFloor(b, k); }
  },
  db_curl: standCurl((k, b) => dumbbells(b, k)),
  hammer_curl: standCurl((k, b) => { for (const a of k.arms) { const f = norm(sub(a.w, a.e)); dumbbell(b, a, [-f[1], f[0], 0]); } }),
  hammer_curl_cable: standCurl((k, b) => rope(b, k, add(between(k), [8, -16, 0]), [120, -196, 0])),
  cable_curl: standCurl((k, b) => { const c = between(k); bar(b, c, 30); cable(b, c, [110, -196, 0]); }),
  bar_curl: standCurl((k, b) => ezbar(b, k), dir(0.05, -1, 0.05), EZ_IN),
  incline_curl: {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: -42, ...SEAT, armR: bones(dir(-0.08, -1, 0.12), sag(lerp(4, 135, p), 0.1)) }),
    props: (k, b) => { seat(b, lowest(k)); backrest(b, O, -42, 0.05, 1.12, 32); dumbbells(b, k); }
  },
  preacher_curl: preacher((k, b) => dumbbells(b, k)),
  preacher_curl_bar: preacher((k, b) => ezbar(b, k), EZ_IN),
  preacher_curl_machine: preacher((k, b) => {
    // a handle on a lever that turns about the elbows
    const c = between(k), e = k.arms[0].e, z = Math.abs(e[2]) + 22;
    bar(b, c, z);
    for (const s of [-1, 1]) { b.capsule([c[0], c[1], s * z], [e[0], e[1], s * z], 4, 4, 'metal', { bias: s * 20 }); b.disc([e[0], e[1], s * z], [0, 0, 1], 11, 'metal', { bias: s * 24 }); }
  }),
  bayesian_curl: {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: 6, ...STAND, armR: bones(sag(-28, 0.12), sag(lerp(-18, 118, p), 0.1)), armL: mirror3(HANG) }),
    props: (k, b) => { handle(b, k.arms[0], [0, 0, 1]); cable(b, grip(k.arms[0]), [-190, -150, 46]); bodyFloor(b, k); }
  },
  pushdown: {
    cam: Q, period: 2.6,
    pose: p => ({ hip: O, pitch: 10, ...STAND, armR: bones(sag(-6, 0.1), sag(lerp(105, 4, p), 0.08)) }),
    props: (k, b) => { const c = between(k); bar(b, c, 26); cable(b, c, [70, 250, 0]); bodyFloor(b, k); }
  },
  pushdown_single: {
    cam: Q, period: 2.6,
    pose: p => ({ hip: O, pitch: 8, ...STAND, armR: bones(sag(-6, 0.1), sag(lerp(105, 4, p), 0.08)), armL: mirror3(HANG) }),
    props: (k, b) => { handle(b, k.arms[0], [0, 0, 1]); cable(b, grip(k.arms[0]), [70, 250, 46]); bodyFloor(b, k); }
  },
  overhead_extension: {
    cam: Q, period: 2.8,
    pose: p => ({
      hip: O, pitch: 18, legR: reach([55, -186, 24], [1, 0, 0.1]), legL: reach([-50, -188, -24], [1, 0, -0.1]),
      armR: bones(sag(160, 0.12), sag(lerp(304, 164, p), 0.06)) // folds behind the head
    }),
    props: (k, b) => { const c = between(k); for (const a of k.arms) b.line(grip(a), c, 'cable', 3); cable(b, c, [-200, 30, 0]); bodyFloor(b, k); }
  },
  overhead_extension_db: seatedOverhead(-0.1, -0.32, (k, b) => {
    const c = between(k), a = k.arms[0], u = norm(sub(a.w, a.e)), ax = norm([u[0], u[1], 0]);
    b.capsule(c, add(c, mul(ax, -24)), 3, 3, 'metal'); b.capsule(add(c, mul(ax, 2)), add(c, mul(ax, 11)), 12, 12, 'metal', { bias: 4 }); b.capsule(add(c, mul(ax, -22)), add(c, mul(ax, -31)), 12, 12, 'metal', { bias: 4 });
  }),
  overhead_extension_ez: seatedOverhead(0, EZ_IN, (k, b) => ezbar(b, k)),
  dip_press: {
    cam: Q, period: 2.6,
    pose: p => { const S = SH(O, 0); return { hip: O, pitch: 0, ...SEAT, armR: reach(mix(at(S, 14, -50, 56), at(S, 6, -110, 54), p), [-1, 0.4, 0.15]) }; },
    props: (k, b) => { seat(b, lowest(k)); backrest(b, O, 0); for (const a of k.arms) handle(b, a, [1, 0, 0]); }
  },
  skull_crusher: skullCrusher((k, b) => ezbar(b, k), EZ_IN),
  skull_crusher_db: skullCrusher((k, b) => dumbbells(b, k, [1, 0, 0])),
  dip: {
    cam: { yaw: 50, pitch: 4 }, period: 2.8,
    pose: p => ({ hip: [0, lerp(-6, -70, p), 0], pitch: 12, armR: reach([18, 0, 56], [-1, 0.25, 0.15]), legR: bones(dir(0.1, -1, 0.05), dir(-1, -0.45, 0)), footR: dir(-1, -0.3, 0) }),
    props: (k, b) => {
      for (const [i, a] of k.arms.entries()) { const g = grip(a), z = i ? -56 : 56; b.capsule(add(g, [-60, 0, 0]), add(g, [70, 0, 0]), 4, 4, 'metal', { bias: -3 }); b.capsule([g[0] + 66, g[1], z], [g[0] + 66, -225, z], 4, 4, 'metal', { bias: -3 }); }
      floor(b, -225);
    }
  },
  assisted_dip: {
    cam: { yaw: 50, pitch: 4 }, period: 2.8,
    pose: p => ({ hip: [0, lerp(-6, -70, p), 0], pitch: 12, armR: reach([18, 0, 56], [-1, 0.25, 0.15]), legR: bones(dir(0.1, -1, 0.05), dir(-1, -0.3, 0)), footR: dir(-1, -0.3, 0) }),
    props: (k, b) => {
      for (const a of k.arms) { const g = grip(a); b.capsule(add(g, [-60, 0, 0]), add(g, [70, 0, 0]), 4, 4, 'metal', { bias: -3 }); }
      const hy = k.legs[0].k[1] - 12; b.beam([-110, hy - 6, 0], [24, hy - 6, 0], 30, 10, 'pad');
      b.beam([-40, hy - 12, 0], [-40, -210, 0], 6, 10); floor(b, -210);
    }
  },
  shrug: {
    cam: { yaw: 64, pitch: 6 }, period: 2.4,
    pose: p => ({ hip: O, pitch: 0, shrug: lerp(0, 15, p), ...STAND, armR: bones(dir(0.02, -1, 0.1)) }),
    props: (k, b) => { dumbbells(b, k, [1, 0, 0]); bodyFloor(b, k); }
  },
  shrug_barbell: barShrug((k, b) => barbell(b, k)),
  shrug_ez_bar: barShrug((k, b) => ezbar(b, k), bones(dir(0.2, -1, 0.03), dir(0.2, -1, EZ_IN))),
  shrug_machine: {
    cam: { yaw: 58, pitch: 8 }, period: 2.4,
    pose: p => ({ hip: O, pitch: 0, shrug: lerp(0, 15, p), ...STAND, armR: bones(dir(0.02, -1, 0.14)) }),
    props: (k, b) => {
      const fy = lowest(k);
      for (const [i, a] of k.arms.entries()) { const g = grip(a), z = g[2] + (i ? -14 : 14); handle(b, a, [1, 0, 0]); b.capsule([g[0] - 10, g[1], z], [g[0] + 96, -40, z], 3.6, 3.6, 'metal', { bias: 6 }); b.capsule([g[0] + 96, -40, z], [g[0] + 96, fy, z], 4.5, 4.5, 'metal', { bias: -10 }); b.capsule([g[0], g[1], g[2]], [g[0], g[1], z], 3, 3, 'metal'); }
      floor(b, fy);
    }
  },
  wrist_curl: wristCurl((k, b) => dumbbells(b, k)),
  wrist_curl_bar: wristCurl((k, b) => barbell(b, k, 100, 26)),
  wrist_curl_ez: wristCurl((k, b) => ezbar(b, k)),
  wrist_curl_cable: wristCurl((k, b) => { const c = between(k); bar(b, c, 42); cable(b, c, [236, -78, 0]); }),
  cable_crunch: {
    cam: Q, period: 3,
    pose: p => ({
      hip: O, pitch: lerp(12, 40, p), curl: lerp(0, 55, p), head: lerp(0, 15, p),
      legR: bones(dir(0.12, -1, 0.08), dir(-1, -0.12, 0)), footR: dir(-1, -0.25, 0),
      armR: { body: [1.12, 10, 22], hint: [0.2, -1, 0.9] }
    }),
    props: (k, b) => { const c = add(between(k), [10, 24, 0]); for (const a of k.arms) b.line(grip(a), c, 'cable', 3); cable(b, c, [70, 260, 0]); bodyFloor(b, k); }
  },
  machine_crunch: {
    cam: Q, period: 3,
    pose: p => ({ hip: O, pitch: lerp(-6, 26, p), curl: lerp(0, 38, p), head: lerp(0, 12, p), ...SEAT, armR: { body: [0.95, 22, 34], hint: [0, -1, 0.5] } }),
    props: (k, b) => { seat(b, lowest(k)); for (const a of k.arms) handle(b, a, [0, 0, 1]); }
  },
  back_extension_machine: {
    cam: Q, period: 3,
    pose: p => ({ hip: O, pitch: lerp(42, -14, p), ...SEAT, armR: { body: [0.8, 26, -18], hint: [0.2, -1, 0.5] } }),
    props: (k, b) => {
      const c = k.at(0.92, -36, 0); roller(b, c, 11, 36);
      for (const z of [-46, 46]) { b.capsule([c[0], c[1], z], [-6, -8, z], 3.6, 3.6, 'metal', { bias: z > 0 ? 6 : -20 }); b.disc([-6, -8, z], [0, 0, 1], 9, 'metal', { bias: z > 0 ? 8 : -20 }); }
      seat(b, lowest(k)); b.beam([-40, -14, 0], [-46, 26, 0], 26, 10, 'pad');
    }
  },
  woodchopper: {
    cam: { yaw: 72, pitch: 8 }, period: 2.8,
    pose: p => {
      const tw = lerp(36, -34, p), hip: V3 = [0, lerp(-6, -22, p), 0];
      const chest = add(hip, [0, 110, 0]);
      const H = add(chest, mul(norm(mix(dir(0.35, 0.8, 0.5), dir(0.55, -0.85, -0.35), p)), 78));
      return {
        hip, pitch: 4, twist: tw, legR: reach([8, -184, 50], [1, 0, 0.3]),
        armR: reach(H, [0.3, -0.5, 0.6]), armL: reach(add(H, [0, -6, -8]), [0.3, -0.5, -0.6])
      };
    },
    props: (k, b) => { const c = between(k); bar(b, c, 12); cable(b, c, [0, 250, 210]); bodyFloor(b, k); }
  },
  hanging_leg_raise: {
    cam: Q, period: 3,
    pose: p => ({ hip: O, pitch: lerp(0, -10, p), armR: reach([6, 228, 58], [0, -1, 0.5]), legR: bones(sag(lerp(4, 98, p), 0.07), sag(lerp(2, 70, p), 0.04)) }),
    props: (k, b) => bar(b, [6, 236, 0], 110)
  },
  reverse_crunch: {
    cam: Q, period: 3,
    pose: p => {
      const pitch = lerp(-90, -106, p), u: V3 = [Math.sin(rad(pitch)), Math.cos(rad(pitch)), 0];
      return {
        hip: sub([-120, 0, 0], mul(u, 120)), pitch,
        legR: bones(mix(dir(0.25, 1, 0.08), dir(-0.75, 0.66, 0.08), p), mix(dir(1, 0.05, 0.03), dir(0.2, 1, 0.03), p)),
        armR: bones(dir(1, -0.1, 0.15), dir(1, -0.02, 0.1)), handR: dir(1, -0.05, 0)
      };
    },
    props: (k, b) => { b.beam([-215, -27, 0], [120, -27, 0], 32, 6, 'pad'); floor(b, -30); }
  },
  decline_situp: {
    cam: Q, period: 3,
    pose: p => ({
      hip: O, pitch: lerp(-114, -30, p), head: lerp(10, 0, p),
      legR: bones(dir(0.8, 0.6, 0.08), dir(0.5, -0.86, 0.03)),
      armR: { body: [0.86, 26, -18], hint: [0.2, -1, 0.4] }
    }),
    props: (k, b) => {
      const y = (x: number) => 0.445 * x - 30;
      b.beam([-200, y(-200), 0], [100, y(100), 0], 22, 10, 'prop', { across: [0, 0, 1] });
      roller(b, [136, -10, 0], 9, 30);
      b.beam([-150, y(-150) - 6, 0], [-150, -150, 0], 5, 9); b.beam([80, y(80) - 6, 0], [80, -150, 0], 5, 9); floor(b, -150);
    }
  },
  leg_press: {
    cam: Q, period: 3.2,
    pose: p => ({
      hip: O, pitch: -48, legR: reach(mix([58, 52, 30], [118, 128, 30], p), [-0.6, 1, 0.25]), footR: dir(-0.73, 0.68, 0),
      armR: reach([10, 8, 62], [-0.3, -1, 0.6])
    }),
    props: (k, b) => {
      const l = k.legs[0], s = norm(sub(l.a, l.k)), tan = dir(-0.73, 0.68, 0), rail = dir(0.68, 0.73, 0);
      const c = add(add(mix(l.heel, l.toe, 0.5), mul(rail, 10)), mul(s, 0));
      b.beam(add([c[0], c[1], 0], mul(tan, -46)), add([c[0], c[1], 0], mul(tan, 50)), 46, 9, 'prop', { layer: 1, bias: -80 });
      backrest(b, O, -48, -0.1, 1.15, 33); b.beam([-40, -30, 0], [40, -30, 0], 30, 10);
      b.capsule([10, -36, 0], add([c[0], c[1], 0], mul(rail, -20)), 4, 4, 'metal', { layer: 0 });
      b.beam([0, -36, 0], [0, -64, 0], 6, 10); floor(b, -64);
    }
  },
  split_squat: {
    cam: Q, period: 3.2,
    pose: p => ({
      hip: mix(O, [12, -62, 0], p), pitch: 10, armR: bones(dir(0.02, -1, 0.14)),
      legR: reach([52, -176, 22], [1, 0.1, 0.2]), legL: reach([-132, -112, -22], [0.15, -1, 0]), footL: dir(-1, -0.25, 0)
    }),
    props: (k, b) => { dumbbells(b, k); const fy = k.legs[0].a[1] - 15; bench(b, -185, -95, k.legs[1].a[1] - 12, fy, 22); }
  },
  seated_leg_curl: {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: -8, legR: bones(dir(1, -0.02, 0.12), mix(dir(0.97, -0.25, 0.02), dir(-0.45, -0.89, 0.02), p)), armR: reach([20, -6, 64], [-0.2, -1, 0.6]) }),
    props: (k, b) => { shinPad(b, k, 1); roller(b, [62, 22, 0], 9, 40); seat(b, -140); backrest(b, O, -8); }
  },
  lying_leg_curl: {
    cam: { yaw: 30, pitch: 14 }, period: 2.8,
    pose: p => ({
      hip: O, pitch: 92, head: -18, legR: bones(dir(-1, -0.04, 0.12), mix(dir(-1, -0.05, 0.04), dir(0.35, 0.94, 0.04), p)),
      armR: bones(dir(0.75, -0.62, 0.3), dir(0.65, -0.3, 0.05))
    }),
    props: (k, b) => { shinPad(b, k, 1); bench(b, -110, 200, -20, -90, 22); }
  },
  leg_extension: {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: -10, legR: bones(dir(1, -0.03, 0.12), mix(dir(-0.15, -1, 0.02), dir(0.98, 0.12, 0.02), p)), armR: reach([15, -8, 64], [-0.2, -1, 0.6]) }),
    props: (k, b) => { shinPad(b, k, -1); seat(b, -150); backrest(b, O, -10); }
  },
  hip_abduction: hipMachine(false),
  hip_abduction_cable: {
    cam: { yaw: 74, pitch: 6 }, period: 2.8,
    pose: p => { const a = lerp(2, 38, p); return { hip: O, pitch: 0, legR: bones(side(a, 0.04), side(a, 0.02)), legL: bones(dir(0, -1, -0.05)), armR: reach([22, 34, 58], [-0.6, -0.4, 1]), armL: reach([14, 52, -112], [0, -1, -0.4]) }; },
    props: (k, b) => {
      const fy = Math.min(k.legs[1].heel[1], k.legs[1].toe[1]) - 6, a = k.legs[0].a;
      b.beam([14, fy, -122], [14, 130, -122], 8, 10); b.disc(a, norm(sub(a, k.legs[0].k)), 10, 'pad', { bias: 6 });
      cable(b, a, [26, fy + 16, -114]); floor(b, fy);
    }
  },
  hip_adduction: hipMachine(true),
  standing_calf_raise: {
    cam: Q, period: 2.2,
    pose: p => {
      const fd = mix(dir(1, -0.12, 0.02), dir(0.62, -0.78, 0.02), p);
      return { hip: [0, -32 * norm(fd)[1] - 4, 0], pitch: 0, ...STAND, footR: fd, armR: reach(at(SH(O, 0), 6, 16, 56), [0, -1, 0.6]) };
    },
    props: (k, b) => {
      const t = k.legs[0].toe, top = t[1] - 6;
      b.beam([t[0] - 30, top - 8, 0], [t[0] + 12, top - 8, 0], 40, 16);
      b.beam(add(k.at(1.06, -4, 0), [0, 0, -60]), add(k.at(1.06, -4, 0), [0, 0, 60]), 12, 12, 'pad', { layer: 1, across: [1, 0, 0], bias: -40 });
      floor(b, top - 16);
    }
  },
  standing_calf_raise_db: {
    cam: Q, period: 2.2,
    pose: p => { const fd = mix(dir(1, -0.12, 0.02), dir(0.62, -0.78, 0.02), p); return { hip: [0, -32 * norm(fd)[1] - 4, 0], pitch: 0, ...STAND, footR: fd, armR: HANG }; },
    props: (k, b) => {
      const t = k.legs[0].toe, top = t[1] - 6;
      b.beam([t[0] - 30, top - 8, 0], [t[0] + 12, top - 8, 0], 40, 16); dumbbells(b, k, [1, 0, 0]); floor(b, top - 16);
    }
  },
  seated_calf_raise: {
    cam: Q, period: 2.2,
    pose: p => ({ hip: O, pitch: 0, legR: reach([92, lerp(-100, -88, p), 22], [1, 0.3, 0]), footR: mix(dir(1, -0.08, 0), dir(0.7, -0.7, 0), p), armR: reach([60, 26, 36], [-0.3, -1, 0.4]) }),
    props: (k, b) => {
      const kn = k.legs[0].k; roller(b, [kn[0] - 8, kn[1] + 18, 0], 9, 42);
      const t = k.legs[0].toe; b.beam([t[0] - 26, t[1] - 12, 0], [t[0] + 10, t[1] - 12, 0], 40, 12);
      seat(b, t[1] - 18);
    }
  },
  hip_thrust: hipThrust((k, b) => roller(b, add(k.at(0, 30, 0), [6, 0, 0]), 9, 44)),
  hip_thrust_barbell: hipThrust((k, b) => {
    const c = add(k.at(0, 30, 0), [6, 4, 0]);
    roller(b, c, 8, 26); bar(b, c, 112);
    for (const s of [-1, 1]) for (const o of [82, 90]) b.disc(add(c, [0, 0, s * o]), [0, 0, 1], 30, 'metal', { bias: s * 30 });
  }),
  glute_kickback_machine: {
    cam: Q, period: 2.6,
    pose: p => {
      const S = SH(O, 32);
      return {
        hip: O, pitch: 32, legR: bones(sag(lerp(58, -24, p), 0.07), sag(lerp(-34, -30, p), 0.04)), footR: dir(lerp(0.6, 0.45, p), -1, 0), footL: dir(1, -0.12, 0),
        legL: bones(dir(0.1, -1, -0.07), dir(0, -1, -0.04)), armR: reach(at(S, 84, -40, 36), [-0.3, -1, 0.5])
      };
    },
    props: (k, b) => {
      const l = k.legs[1], fy = Math.min(l.heel[1], l.toe[1]) - 6, r = k.legs[0], sole = add(mix(r.heel, r.toe, 0.4), mul(norm(sub(r.a, r.k)), 8)), z = r.a[2];
      const n = norm(sub(r.toe, r.heel));
      b.beam(add([sole[0], sole[1], z], mul(n, -24)), add([sole[0], sole[1], z], mul(n, 24)), 18, 7, 'prop', { bias: 4 });
      b.capsule([sole[0], sole[1], z + 22], [104, 6, z + 22], 3.6, 3.6, 'metal', { bias: -6 });
      const c0 = k.at(0.45, 40, 0), c1 = k.at(1.02, 38, 0); b.beam([c0[0], c0[1], 0], [c1[0], c1[1], 0], 26, 11, 'pad', { bias: -40 });
      b.beam([150, fy, 0], [150, 92, 0], 8, 10); bar(b, between(k), 56); floor(b, fy);
    }
  },
  glute_kickback: {
    cam: Q, period: 2.6,
    pose: p => {
      const S = SH(O, 32);
      return {
        hip: O, pitch: 32, legR: bones(sag(lerp(6, -42, p), 0.07), sag(lerp(4, -30, p), 0.04)),
        legL: bones(dir(0.1, -1, -0.07), dir(0, -1, -0.04)), armR: reach(at(S, 84, -40, 36), [-0.3, -1, 0.5])
      };
    },
    props: (k, b) => {
      const fy = lowest(k);
      b.beam([172, fy, 0], [172, 120, 0], 8, 10); bar(b, between(k), 60);
      cable(b, k.legs[0].a, [160, fy + 14, 20]); floor(b, fy);
    }
  },
  lunge: {
    cam: Q, period: 3.2,
    pose: p => ({
      hip: mix([0, -12, 0], [-6, -84, 0], p), pitch: 4, armR: bones(dir(0.02, -1, 0.14)),
      legR: reach([72, -184, 22], [1, 0.1, 0.2]), legL: reach([-98, -176, -22], [0.1, -1, 0]), footL: dir(0.55, -0.83, 0)
    }),
    props: (k, b) => { dumbbells(b, k); bodyFloor(b, k); }
  },
  back_squat: squat({
    ankleX: 6, hip1: [-58, -106, 0], pitch: [4, 40], arms: () => ({ body: [1.0, -8, 64], hint: [-0.3, -1, 0.3] }),
    props: (k, b) => { const c = k.at(1.03, -12, 0), ax: V3 = norm(sub(k.at(1.03, -12, 1), c)); b.capsule(add(c, mul(ax, -112)), add(c, mul(ax, 112)), 3.2, 3.2, 'metal'); for (const s of [-1, 1]) for (const o of [86, 94]) b.disc(add(c, mul(ax, s * o)), ax, 30, 'metal', { bias: s * 30 }); }
  }),
  goblet_squat: squat({
    ankleX: 6, hip1: [-50, -110, 0], pitch: [4, 26], arms: () => ({ body: [0.8, 36, 12], hint: [0, -1, 0.5] }),
    props: (k, b) => { const c = between(k), u = norm(sub(k.at(1), k.at(0))); b.capsule(add(c, mul(u, -14)), add(c, mul(u, 14)), 3, 3, 'metal'); for (const s of [-1, 1]) b.capsule(add(c, mul(u, s * 14)), add(c, mul(u, s * 22)), 11, 11, 'metal'); }
  }),
  hack_squat: {
    cam: Q, period: 3.2,
    pose: p => ({ hip: mix(O, [30, -100, 0], p), pitch: -18, legR: reach([82, -170, 30], [1, 0.2, 0.35]), armR: { body: [1.02, 6, 60], hint: [0, -1, 0.3] } }),
    props: (k, b) => {
      const hip = k.at(0); backrest(b, hip, -18, -0.1, 1.15, 33);
      b.beam(add(k.at(1.07, -2, 0), [0, 0, -60]), add(k.at(1.07, -2, 0), [0, 0, 60]), 11, 12, 'pad', { layer: 1, across: [1, 0, 0], bias: -40 });
      const fy = lowest(k); b.beam([40, fy - 4, 0], [140, fy + 10, 0], 40, 9); floor(b, fy - 10);
    }
  },
  back_extension: {
    cam: Q, period: 3,
    pose: p => ({ hip: O, pitch: lerp(132, 46, p), head: lerp(16, -4, p), legR: bones(dir(-0.72, -0.7, 0.07)), armR: { body: [0.86, 26, -18], hint: [0, -1, 0.5] } }),
    props: (k, b) => {
      const l = dir(-0.72, -0.7, 0), f = dir(0.7, -0.72, 0);
      const c = add(add(O, mul(l, 28)), mul(f, 26)); b.beam(add(c, mul(l, -22)), add(c, mul(l, 22)), 30, 14, 'pad');
      const a = k.legs[0].a; roller(b, add([a[0], a[1], 0], mul(f, -16)), 8, 30);
      const t = k.legs[0].toe, fy = t[1] - 62;
      b.beam(add([t[0], t[1], 0], mul(l, 12)), add([c[0], c[1], 0], mul(f, 10)), 6, 8);
      b.beam([t[0] - 10, t[1] - 8, 0], [t[0] - 10, fy, 0], 6, 8); floor(b, fy);
    }
  },
  deadlift: {
    cam: Q, period: 3.4,
    pose: p => ({ hip: mix([-66, -116, 0], O, p), pitch: lerp(52, 0, p), legR: reach([10, -188, 22], [1, 0, 0.2]), armR: bones(dir(0.0, -1, 0.1)) }),
    props: (k, b) => { barbell(b, k); bodyFloor(b, k); }
  },
  rdl: rdl((k, b) => barbell(b, k)),
  rdl_db: rdl((k, b) => dumbbells(b, k)),

  // ---------- cardio ----------
  run: { cam: Q, period: 0.75, cycle: true, pose: t => runPose(t, { swing: 40, lift: 80, arm: 38, elbow: 95, pitch: 10, bob: 4 }), props: (k, b) => floor(b, -212) },
  treadmill_run: { cam: Q, period: 0.75, cycle: true, pose: t => runPose(t, { swing: 40, lift: 80, arm: 38, elbow: 95, pitch: 10, bob: 4 }), props: (k, b) => treadmill(b, -212) },
  walk: { cam: Q, period: 1.2, cycle: true, pose: t => runPose(t, { swing: 24, lift: 42, arm: 20, elbow: 18, pitch: 8, bob: 2 }), props: (k, b) => treadmill(b, -208, 8) },
  bike: {
    cam: Q, period: 1.1, cycle: true,
    pose: t => {
      const C: V3 = [92, -118, 0], a = t * Math.PI * 2;
      const pedal = (ph: number, z: number): V3 => [C[0] + 28 * Math.cos(ph), C[1] + 28 * Math.sin(ph) + 10, z];
      return { hip: O, pitch: 28, legR: reach(pedal(-a, 24), [1, 0.6, 0.1]), legL: reach(pedal(-a + Math.PI, -24), [1, 0.6, -0.1]), armR: reach([118, 62, 26], [-0.3, -1, 0.5]) };
    },
    props: (k, b, t) => {
      const C: V3 = [92, -118, 0], a = t * Math.PI * 2;
      b.beam([-24, -26, 0], [30, -26, 0], 16, 10, 'pad'); b.capsule([0, -30, 0], C, 4, 4, 'metal', { bias: -30 });
      b.capsule(C, [120, 40, 0], 4, 4, 'metal', { bias: -30 }); bar(b, [120, 52, 0], 32);
      b.disc([150, -112, 0], [0, 0, 1], 32, 'metal', { bias: -40 });
      for (const [s, z] of [[0, 30], [Math.PI, -30]] as const) b.capsule([C[0], C[1], z * 0.6], [C[0] + 28 * Math.cos(-a + s), C[1] + 28 * Math.sin(-a + s), z], 3, 3, 'metal');
      floor(b, -172);
    }
  },
  elliptical: {
    cam: Q, period: 1.3, cycle: true,
    pose: t => {
      const a = t * Math.PI * 2, E: V3 = [30, -176, 0];
      const pedal = (ph: number, z: number): V3 => [E[0] + 30 * Math.cos(ph), E[1] + 10 * Math.sin(ph) + 14, z];
      const hand = (ph: number, z: number): V3 => [60 + 22 * Math.cos(ph + Math.PI), 40 + 4 * Math.sin(ph + Math.PI), z];
      return {
        hip: [0, -4 + 3 * Math.sin(2 * a), 0], pitch: 4,
        legR: reach(pedal(a, 24), [1, 0.2, 0.2]), legL: reach(pedal(a + Math.PI, -24), [1, 0.2, -0.2]),
        armR: reach(hand(a, 30), [-0.4, -1, 0.5]), armL: reach(hand(a + Math.PI, -30), [-0.4, -1, -0.5])
      };
    },
    props: (k, b) => {
      for (const i of [0, 1] as const) { const g = grip(k.arms[i]), f = k.legs[i].a; b.capsule(add(g, [0, 18, 0]), [f[0] + 10, f[1] - 10, g[2]], 3, 3, 'metal', { bias: -20 }); }
      floor(b, -205);
    }
  },
  rower: {
    cam: Q, period: 2.6,
    pose: p => {
      const lp = sstep(0, 0.55, p), tp = sstep(0.25, 0.8, p), ap = sstep(0.55, 1, p);
      const hip: V3 = [lerp(50, -46, lp), 0, 0], pitch = lerp(28, -20, tp);
      const S = SH(hip, pitch), s = Math.sin(rad(pitch)), c = Math.cos(rad(pitch));
      const ribs: V3 = [hip[0] + s * 70 + c * 40, hip[1] + c * 70 - s * 40, 18];
      return { hip, pitch, legR: reach([128, -66, 16], [0.3, 1, 0.2]), armR: reach(mix(at(S, 110, -26, 16), ribs, ap), [-0.8, -0.6, 0.4]), footR: dir(0.6, 0.8, 0) };
    },
    props: (k, b) => {
      const c = between(k), hx = k.at(0)[0];
      bar(b, c, 26); cable(b, c, [214, -20, 0]); b.disc([214, -20, 0], [0, 0, 1], 30, 'metal', { bias: -40 });
      b.beam([-140, -40, 0], [220, -40, 0], 14, 8); b.beam([hx - 22, -28, 0], [hx + 24, -28, 0], 24, 10, 'pad');
      b.beam([140, -90, 0], [116, -40, 0], 34, 8); floor(b, -46);
    }
  }
} satisfies Record<string, Motion>;

export type MotionId = keyof typeof MOTIONS;

function inclinePress(from: V3, to: V3, load: (k: Skeleton, b: Builder) => void): Motion {
  return {
    cam: Q, period: 3,
    pose: p => {
      const S = SH(O, -52);
      return { hip: O, pitch: -52, ...SEAT, armR: reach(mix(at(S, ...from), at(S, ...to), p), [0.1, -1, 0.6]) };
    },
    props: (k, b) => { seat(b, lowest(k), -30, 60); backrest(b, O, -52, 0.05, 1.12, 32); load(k, b); }
  };
}

function preacher(load: (k: Skeleton, b: Builder) => void, out = 0.06): Motion {
  return {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: 14, ...SEAT, armR: bones(sag(52, 0.08), sag(lerp(64, 168, p), out)) }),
    props: (k, b) => {
      const a = k.arms[0], d = norm(sub(a.e, a.s)), dn: V3 = [d[1], -d[0], 0];
      const p0 = add(mix(a.s, a.e, 0.2), mul(dn, 15)), p1 = add(a.e, add(mul(dn, 15), mul(d, 8)));
      b.beam([p0[0], p0[1], 0], [p1[0], p1[1], 0], 44, 10, 'pad', { layer: 1, bias: -60 });
      seat(b, lowest(k)); load(k, b);
    }
  };
}

function rowMachine(pitch: number, z0: number, z1: number, supported: boolean): Motion {
  return {
    cam: Q, period: 3,
    pose: p => {
      const S = SH(O, pitch);
      const from = supported ? at(S, 40, -100, z0) : at(S, 104, -28, z0), to = supported ? at(S, -15, -40, z1) : at(S, 20, -40, z1);
      return { hip: O, pitch, ...SEAT, armR: reach(mix(from, to, p), [-1, -0.5, 0.35]) };
    },
    props: (k, b) => {
      const S = SH(O, pitch), u: V3 = [Math.sin(rad(pitch)), Math.cos(rad(pitch)), 0], f: V3 = [Math.cos(rad(pitch)), -Math.sin(rad(pitch)), 0];
      if (supported) b.beam(add(add(O, mul(u, 50)), mul(f, 36)), add(add(O, mul(u, 120)), mul(f, 32)), 22, 11, 'pad', { layer: 1, bias: -80 });
      else b.beam(at(S, 40, -86, 0), at(S, 38, -10, 0), 22, 11, 'pad', { layer: 1, bias: -80 });
      for (const [i, a] of k.arms.entries()) { handle(b, a); b.capsule(grip(a), at(S, 150, -150, i ? -50 : 50), 3, 3, 'metal', { bias: -40 }); }
      seat(b, lowest(k));
    }
  };
}

function seatedOverhead(upper: number, fore: number, load: (k: Skeleton, b: Builder) => void): Motion {
  return {
    cam: Q, period: 2.8,
    pose: p => ({ hip: O, pitch: -2, ...SEAT, armR: bones(sag(174, upper), sag(lerp(306, 184, p), fore)) }),
    props: (k, b) => { seat(b, lowest(k)); backrest(b, O, -2, -0.05, 0.7); load(k, b); }
  };
}

/** Incline bench under the chest, for a torso lean of 56 degrees. */
function pronePad(b: Builder, fy: number) {
  const u: V3 = [Math.sin(rad(56)), Math.cos(rad(56)), 0], f: V3 = [Math.cos(rad(56)), -Math.sin(rad(56)), 0];
  const q = (s: number): V3 => add(mul(u, s), mul(f, 34));
  b.beam(q(4), q(120), 20, 11, 'pad', { layer: 0, bias: -20 }); b.beam(add(q(60), mul(f, 6)), [q(60)[0], fy, 0], 6, 10); floor(b, fy);
}
const PRONE = { hip: O, pitch: 56, head: -14, legR: bones(dir(-0.3, -1, 0.12), dir(-0.5, -1, 0.04)) };

function skullCrusher(load: (k: Skeleton, b: Builder) => void, out = 0.08): Motion {
  return {
    cam: Q, period: 2.8,
    pose: p => {
      const th = rad(lerp(106, 212, p));
      return { hip: O, pitch: -90, armR: bones(dir(-0.3, 1, 0.08), dir(Math.cos(th), Math.sin(th), out)), legR: reach([62, -82, 34], [0.6, 1, 0.1]) };
    },
    props: (k, b) => { flatBench(k, b); load(k, b); }
  };
}

function barShrug(load: (k: Skeleton, b: Builder) => void, arms: Limb = bones(dir(0.2, -1, 0.1))): Motion {
  return {
    cam: { yaw: 58, pitch: 6 }, period: 2.4,
    pose: p => ({ hip: O, pitch: 0, shrug: lerp(0, 15, p), ...STAND, armR: arms }),
    props: (k, b) => { load(k, b); bodyFloor(b, k); }
  };
}

function wristCurl(load: (k: Skeleton, b: Builder) => void): Motion {
  return {
    cam: { yaw: 26, pitch: 14 }, period: 2.2,
    pose: p => ({ hip: O, pitch: 32, ...SEAT, armR: reach([100, 14, 26], [-0.3, -1, 0.3]), handR: mix(dir(0.55, -0.85, 0), dir(0.6, 0.8, 0), p) }),
    props: (k, b) => { seat(b, lowest(k)); load(k, b); }
  };
}

function shoulderPress(kind: 'machine' | 'dumbbell'): Motion {
  return {
    cam: { yaw: 62, pitch: 6 }, period: 3,
    pose: p => {
      const S = SH(O, -6);
      return { hip: O, pitch: -6, ...SEAT, armR: reach(mix(at(S, 16, 8, 80), at(S, 10, 106, 40), p), [0.05, -1, 0.9]) };
    },
    props: (k, b) => {
      seat(b, lowest(k)); backrest(b, O, -6);
      if (kind === 'dumbbell') dumbbells(b, k); else for (const a of k.arms) handle(b, a, [1, 0, 0]);
    }
  };
}

function hipThrust(load: (k: Skeleton, b: Builder) => void): Motion {
  return {
    cam: Q, period: 3,
    pose: p => {
      const pitch = lerp(-58, -88, p), u: V3 = [Math.sin(rad(pitch)), Math.cos(rad(pitch)), 0];
      const hip = sub([-95, 0, 0], mul(u, 102));
      return { hip, pitch, head: 22, legR: reach([70, -92, 32], [0.3, 1, 0.1]), armR: reach(add(hip, [10, 30, 44]), [0, 1, 0.5]) };
    },
    props: (k, b) => { load(k, b); bench(b, -178, -84, -22, lowest(k), 32); }
  };
}

function rdl(load: (k: Skeleton, b: Builder) => void): Motion {
  return {
    cam: Q, period: 3.4,
    pose: p => ({ hip: mix(O, [-48, -14, 0], p), pitch: lerp(0, 68, p), legR: reach([4, -188, 22], [1, 0, 0.2]), armR: bones(dir(0.0, -1, 0.1)) }),
    props: (k, b) => { load(k, b); bodyFloor(b, k); }
  };
}

function hipMachine(adduct: boolean): Motion {
  return {
    cam: { yaw: 80, pitch: 20 }, period: 2.8,
    pose: p => {
      const q = adduct ? 1 - p : p;
      return { hip: O, pitch: -8, legR: bones(mix(dir(1, -0.04, 0.06), dir(0.8, -0.04, 0.6), q), dir(0.05, -1, 0)), armR: reach([15, -8, 64], [-0.2, -1, 0.6]) };
    },
    props: (k, b) => {
      for (const [i, l] of k.legs.entries()) {
        const s = i ? -1 : 1, z = l.k[2] + s * (adduct ? -18 : 18);
        b.capsule([l.k[0] - 4, l.k[1] + 20, z], [l.k[0] - 4, l.k[1] - 24, z], 8, 8, 'pad');
      }
      seat(b, lowest(k)); backrest(b, O, -8);
    }
  };
}

// ---------- which exercise uses which motion ----------
const BY_ID: Record<string, MotionId> = {
  converging_chest_press: 'machine_press', incline_dumbbell_press: 'incline_db_press', pec_dec: 'pec_dec',
  flat_dumbbell_press: 'db_bench_press', incline_machine_press: 'incline_machine_press', decline_chest_press: 'decline_press',
  high_to_low_cable_fly: 'cable_fly_high', low_to_high_cable_fly: 'cable_fly_low', push_up: 'push_up',
  lat_pulldown: 'lat_pulldown', seated_row: 'machine_row', diverging_seated_row: 'machine_row_wide',
  straight_arm_pulldown: 'straight_arm_pulldown', assisted_pull_up: 'assisted_pull_up', chest_supported_row: 'chest_supported_row',
  single_arm_cable_row: 'cable_row_single', single_arm_dumbbell_row: 'db_row',
  converging_shoulder_press: 'machine_shoulder_press', dumbbell_shoulder_press: 'db_shoulder_press',
  lateral_raise: 'lateral_raise', cable_lateral_raise: 'cable_lateral_raise', rear_delt_fly: 'rear_delt_fly',
  face_pull: 'face_pull', front_raise: 'front_raise',
  incline_dumbbell_curl: 'incline_curl', preacher_curl: 'preacher_curl', hammer_curl: 'hammer_curl', cable_curl: 'cable_curl',
  bayesian_cable_curl: 'bayesian_curl', ez_bar_curl: 'bar_curl', reverse_curl: 'bar_curl',
  overhead_triceps_extension: 'overhead_extension', triceps_pushdown: 'pushdown', tricep_press_machine: 'dip_press',
  skull_crusher: 'skull_crusher', single_arm_cable_extension: 'pushdown_single', assisted_dip: 'assisted_dip',
  shrug: 'shrug', wrist_curl: 'wrist_curl', reverse_wrist_curl: 'wrist_curl',
  cable_crunch: 'cable_crunch', machine_crunch: 'machine_crunch', cable_woodchopper: 'woodchopper',
  hanging_leg_raise: 'hanging_leg_raise', reverse_crunch: 'reverse_crunch', decline_sit_up: 'decline_situp',
  leg_press: 'leg_press', bulgarian_split_squat: 'split_squat', seated_leg_curl: 'seated_leg_curl', lying_leg_curl: 'lying_leg_curl',
  leg_extension: 'leg_extension', hip_abduction: 'hip_abduction', hip_adduction: 'hip_adduction',
  standing_calf_raise: 'standing_calf_raise', seated_calf_raise: 'seated_calf_raise', hip_thrust: 'hip_thrust',
  cable_glute_kickback: 'glute_kickback', walking_lunge: 'lunge', hack_squat: 'hack_squat', goblet_squat: 'goblet_squat',
  back_extension_45: 'back_extension', barbell_back_squat: 'back_squat', deadlift: 'deadlift', romanian_deadlift: 'rdl',
  barbell_bench_press: 'bench_press', barbell_overhead_press: 'overhead_press',
  chest_fly_dumbbell: 'db_fly', chest_fly_cable: 'cable_fly', incline_barbell_press: 'incline_barbell_press',
  lat_pulldown_machine: 'lat_pulldown_machine', seated_row_cable: 'cable_row', chest_supported_row_dumbbell: 'chest_supported_row_db',
  pull_up: 'pull_up', back_extension_machine: 'back_extension_machine',
  lateral_raise_machine: 'lateral_raise_machine', rear_delt_fly_dumbbell: 'rear_delt_fly_db', rear_delt_fly_cable: 'rear_delt_fly_cable',
  front_raise_cable: 'front_raise_cable', shrug_barbell: 'shrug_barbell', shrug_ez_bar: 'shrug_ez_bar', overhead_triceps_extension_ez_bar: 'overhead_extension_ez', front_raise_ez_bar: 'front_raise_ez',
  wrist_curl_ez_bar: 'wrist_curl_ez', reverse_wrist_curl_ez_bar: 'wrist_curl_ez', close_grip_bench_press_ez_bar: 'close_grip_bench', upright_row_ez_bar: 'upright_row', spider_curl_ez_bar: 'spider_curl',
  shrug_machine: 'shrug_machine',
  preacher_curl_ez_bar: 'preacher_curl_bar', preacher_curl_machine: 'preacher_curl_machine', hammer_curl_cable: 'hammer_curl_cable', dumbbell_curl: 'db_curl',
  overhead_triceps_extension_dumbbell: 'overhead_extension_db', skull_crusher_dumbbell: 'skull_crusher_db', dip: 'dip',
  wrist_curl_barbell: 'wrist_curl_bar', wrist_curl_cable: 'wrist_curl_cable',
  romanian_deadlift_dumbbell: 'rdl_db', hip_thrust_barbell: 'hip_thrust_barbell', hip_abduction_cable: 'hip_abduction_cable',
  standing_calf_raise_dumbbell: 'standing_calf_raise_db', glute_kickback_machine: 'glute_kickback_machine',
  treadmill: 'treadmill_run', jog: 'run', incline_walk: 'walk', stationary_bike: 'bike', elliptical: 'elliptical', rowing_machine: 'rower'
};

/** Name keywords for custom exercises, checked in order. */
const BY_NAME: [RegExp, MotionId][] = [
  [/upright row/, 'upright_row'], [/spider/, 'spider_curl'], [/close.?grip.*(bench|press)/, 'close_grip_bench'], [/hammer/, 'hammer_curl'], [/preacher/, 'preacher_curl'], [/skull|lying tri/, 'skull_crusher'], [/pushdown|push-down/, 'pushdown'],
  [/overhead (tri|ext)|french press/, 'overhead_extension'], [/curl/, 'db_curl'], [/kickback/, 'glute_kickback'],
  [/pull-?up|chin-?up/, 'assisted_pull_up'], [/pulldown|pull-down/, 'lat_pulldown'], [/face pull/, 'face_pull'],
  [/row/, 'machine_row'], [/fly|flye|pec dec/, 'pec_dec'], [/machine.*(lateral|side) raise|(lateral|side) raise.*machine/, 'lateral_raise_machine'], [/lateral|side raise/, 'lateral_raise'], [/front raise/, 'front_raise'],
  [/shrug/, 'shrug'], [/dip/, 'assisted_dip'], [/bench|chest press|push-?up/, 'machine_press'],
  [/shoulder press|overhead press|military/, 'db_shoulder_press'], [/press/, 'machine_press'],
  [/romanian|rdl|stiff/, 'rdl'], [/deadlift/, 'deadlift'], [/hack/, 'hack_squat'], [/squat/, 'goblet_squat'],
  [/lunge|split/, 'lunge'], [/leg press/, 'leg_press'], [/extension/, 'leg_extension'], [/calf/, 'standing_calf_raise'],
  [/thrust|bridge/, 'hip_thrust'], [/crunch|sit-?up/, 'cable_crunch'], [/leg raise|knee raise/, 'hanging_leg_raise'],
  [/chop|twist/, 'woodchopper'], [/bike|cycl/, 'bike'], [/ellip/, 'elliptical'], [/rower|rowing/, 'rower'], [/run|jog|sprint/, 'run'],
  [/walk|hike|stair/, 'walk']
];

/** Primary muscle region to a fallback motion. */
const BY_REGION: Record<string, MotionId> = {
  chest_mid: 'machine_press', chest_upper: 'incline_machine_press', chest_lower: 'decline_press', lats: 'lat_pulldown',
  rhomboids: 'machine_row', traps_mid: 'machine_row', traps_upper: 'shrug', delt_front: 'db_shoulder_press', delt_side: 'lateral_raise',
  delt_rear: 'rear_delt_fly', biceps_long: 'db_curl', biceps_short: 'db_curl', brachialis: 'hammer_curl',
  triceps_long: 'overhead_extension', triceps_lateral: 'pushdown', triceps_medial: 'pushdown',
  forearm_flexors: 'wrist_curl', forearm_extensors: 'wrist_curl', abs: 'cable_crunch', obliques: 'woodchopper',
  quads: 'goblet_squat', glutes: 'hip_thrust', glute_med: 'hip_abduction', hamstrings: 'rdl', hip_adductors: 'hip_adduction',
  gastrocnemius: 'standing_calf_raise', soleus: 'seated_calf_raise', spinal_erectors: 'back_extension'
};

export function motionFor(ex: Pick<Exercise, 'id' | 'name' | 'muscles' | 'tracking'>): MotionId | null {
  if (BY_ID[ex.id]) return BY_ID[ex.id];
  const name = ex.name.toLowerCase();
  for (const [re, id] of BY_NAME) if (re.test(name)) return id;
  if (ex.tracking === 'duration_distance') return 'walk';
  const primary = Object.entries(ex.muscles).sort((a, b) => b[1] - a[1])[0];
  return primary && primary[1] > 0 ? BY_REGION[primary[0]] ?? null : null;
}

/** One frame of a motion at time `t` in periods (any real number; it loops). */
export function renderMotion(id: MotionId, t: number, figure: Figure = 'male') {
  const m: Motion = MOTIONS[id];
  const x = t - Math.floor(t);
  const p = m.cycle ? x : repPhase(x);
  const k = solve(m.pose(p), figure);
  const b = new Builder(m.cam);
  m.props?.(k, b, p);
  b.figure(k);
  return { prims: b.sorted(), box: b.box };
}

/** View box that fits the whole loop, so the camera never moves. */
export function motionBox(id: MotionId, pad = 14, figure: Figure = 'male'): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 24; i++) {
    const { box } = renderMotion(id, i / 24, figure);
    x0 = Math.min(x0, box.x0); y0 = Math.min(y0, box.y0); x1 = Math.max(x1, box.x1); y1 = Math.max(y1, box.y1);
  }
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
}
