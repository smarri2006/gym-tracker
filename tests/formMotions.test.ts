import { describe, expect, it } from 'vitest';
import { MOTIONS, motionBox, motionFor, renderMotion, repPhase, type Motion, type MotionId } from '../src/logic/formMotions';
import { BODY, PHYSIQUES, ik, len, solve, sub, type Figure, type V3 } from '../src/logic/rig';
import { seed } from './fixtures';

const ids = Object.keys(MOTIONS) as MotionId[];
const dist = (a: V3, b: V3) => len(sub(a, b));

describe('form motions', () => {
  it('gives every exercise in the bank a motion', () => {
    for (const ex of seed.exercises) expect(motionFor(ex), ex.id).not.toBeNull();
  });
  it('gives each version of an exercise its own equipment and animation', () => {
    const families = new Map<string, typeof seed.exercises>();
    for (const ex of seed.exercises) {
      const base = ex.name.match(/^(.*) \((Machine|Cable|Dumbbell|Barbell|EZ Bar)\)$/);
      if (!base) continue;
      expect(ex.equipment, ex.id).toBe(base[2].toLowerCase().replace(' ', '_'));
      families.set(base[1], [...(families.get(base[1]) ?? []), ex]);
    }
    expect(families.get('Lateral Raise')!.map(e => e.equipment).sort()).toEqual(['cable', 'dumbbell', 'machine']);
    for (const [name, list] of families) expect(new Set(list.map(e => motionFor(e))).size, name).toBe(list.length);
  });
  it('folds the elbows behind the head on overhead extensions', () => {
    for (const id of ['overhead_extension', 'overhead_extension_db'] as const) for (const p of [0, 0.25, 0.5]) {
      const a = solve(MOTIONS[id].pose(p)).arms[0];
      expect(a.w[0], `${id} ${p}`).toBeLessThan(a.e[0]);
    }
  });
  it('falls back on the name, then the main muscle, for custom exercises', () => {
    expect(motionFor({ id: 'c1', name: 'Cable Hammer Curl', muscles: {}, tracking: 'weight_reps' })).toBe('hammer_curl');
    expect(motionFor({ id: 'c2', name: 'Thing', muscles: { quads: 1, glutes: 0.5 }, tracking: 'weight_reps' })).toBe('goblet_squat');
    expect(motionFor({ id: 'c5', name: 'Machine Lateral Raise', muscles: {}, tracking: 'weight_reps' })).toBe('lateral_raise_machine');
    expect(motionFor({ id: 'c3', name: 'Stairmaster', muscles: {}, tracking: 'duration_distance' })).toBe('walk');
    expect(motionFor({ id: 'c4', name: 'Thing', muscles: {}, tracking: 'weight_reps' })).toBeNull();
  });
  it.each(['male', 'female'] as Figure[])('draws every motion with finite paths and a stable view box (%s)', figure => {
    for (const id of ids) {
      const [, , w, h] = motionBox(id, 14, figure);
      expect(w > 100 && h > 100 && Number.isFinite(w + h), id).toBe(true);
      for (let i = 0; i < 12; i++) {
        const { prims } = renderMotion(id, i / 12, figure);
        expect(prims.length, id).toBeGreaterThan(15);
        for (const p of prims) expect(/NaN|Infinity/.test(p.d), `${id} ${p.d.slice(0, 40)}`).toBe(false);
      }
    }
  });
  it.each(['male', 'female'] as Figure[])('never stretches a bone (%s)', figure => {
    for (const id of ids) for (let i = 0; i < 8; i++) {
      const m: Motion = MOTIONS[id];
      const k = solve(m.pose(m.cycle ? i / 8 : repPhase(i / 8)), figure);
      for (const a of k.arms) {
        expect(dist(a.s, a.e), id).toBeCloseTo(BODY.upperArm, 3);
        expect(dist(a.e, a.w), id).toBeCloseTo(BODY.forearm, 3);
      }
      for (const l of k.legs) {
        expect(dist(l.h, l.k), id).toBeCloseTo(BODY.thigh, 3);
        expect(dist(l.k, l.a), id).toBeCloseTo(BODY.shin, 3);
      }
    }
  });
  it('draws the female figure with narrower shoulders, wider hips and hair', () => {
    const pose = MOTIONS.shrug.pose(0), m = solve(pose, 'male'), f = solve(pose, 'female');
    const shoulders = (k: typeof m) => dist(k.arms[0].s, k.arms[1].s), hips = (k: typeof m) => dist(k.legs[0].h, k.legs[1].h);
    expect(shoulders(f)).toBeLessThan(shoulders(m));
    expect(hips(f)).toBeGreaterThan(hips(m));
    expect(PHYSIQUES.female.body.upperArm).toBe(BODY.upperArm); // same bones, so every motion fits both
    const tones = (fig: Figure) => renderMotion('shrug', 0, fig).prims.map(p => p.tone);
    expect(tones('female')).toContain('hair');
    expect(tones('male')).not.toContain('hair');
  });
  it('reaches targets in range and stops short of ones out of range', () => {
    const [, end] = ik([0, 0, 0], [60, -60, 0], 54, 60, [-1, 0, 0]);
    expect(dist(end, [60, -60, 0])).toBeLessThan(1e-6);
    const [, far] = ik([0, 0, 0], [500, 0, 0], 54, 60, [0, -1, 0]);
    expect(far[0]).toBeCloseTo(114, 2);
  });
  it('goes there and back once per period', () => {
    expect(repPhase(0)).toBe(0);
    expect(repPhase(0.5)).toBe(1);
    expect(repPhase(0.99)).toBe(0);
    expect(repPhase(1.5)).toBe(1);
  });
});
