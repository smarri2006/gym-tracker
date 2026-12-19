import type { DayTemplate, Seed, Split } from '../types';

/** A rest day in the rotation. It has no template. */
export const REST = 'rest';
export const MAX_MAIN = 8;
export const MAX_EXTRAS = 4;

export function defaultSplit(seed: Seed): Split {
  return { name: 'Arnold split', days: [...seed.cycle] };
}

/** Each day once, in rotation order. */
export function splitDays(split: Split): string[] {
  return [...new Set(split.days)];
}

/** Read a stored or imported split, dropping days that have no template. Null when nothing usable is left. */
export function cleanSplit(raw: unknown, templateIds: Set<string>): Split | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!o || !Array.isArray(o.days)) return null;
  const days = o.days.filter((d): d is string => typeof d === 'string' && (d === REST || templateIds.has(d)));
  if (!days.some(d => d !== REST)) return null;
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 60) : 'My split';
  return { name, days };
}

/** A short label for the rotation strip: "Chest / Back" -> "C/B", "Full body A" -> "FBA", "Shoulders" -> "Shoul". */
export function shortLabel(name: string): string {
  const n = name.replace(/\([^)]*\)/g, '').trim() || name.trim();
  const parts = n.split(/\s*[/&+,]\s*|\s+and\s+/i).filter(Boolean);
  if (parts.length > 1) return parts.map(p => p[0].toUpperCase()).join('/');
  if (n.length <= 6) return n;
  const words = n.split(/\s+/);
  return words.length > 1 ? words.map(w => w[0].toUpperCase()).join('').slice(0, 4) : n.slice(0, 5);
}

/** A fresh template id for a day made in the app. */
export function newDayId(taken: Set<string>, name = 'day'): string {
  const base = `day_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'x'}`;
  let id = base, i = 2;
  while (taken.has(id) || id === REST) id = `${base}_${i++}`;
  return id;
}

export type RotationEdit =
  | { op: 'add'; day: string }
  | { op: 'remove'; at: number }
  | { op: 'move'; from: number; to: number };

/** Edit the rotation and keep today's position on the same day where possible. */
export function editRotation(days: string[], index: number, e: RotationEdit): { days: string[]; index: number } {
  const n = days.length, idx = ((index % n) + n) % n;
  const out = [...days];
  if (e.op === 'add') { out.push(e.day); return { days: out, index: idx }; }
  if (e.op === 'remove') {
    if (n <= 1 || e.at < 0 || e.at >= n) return { days, index: idx };
    out.splice(e.at, 1);
    const next = e.at < idx ? idx - 1 : idx;
    return { days: out, index: next % out.length };
  }
  if (e.to < 0 || e.to >= n || e.from < 0 || e.from >= n) return { days, index: idx };
  const [d] = out.splice(e.from, 1);
  out.splice(e.to, 0, d);
  const next = idx === e.from ? e.to : e.from < idx && e.to >= idx ? idx - 1 : e.from > idx && e.to <= idx ? idx + 1 : idx;
  return { days: out, index: next };
}

export interface PresetDay { key: string; name: string; main: string[]; extras: string[] }
export interface Preset { id: string; name: string; blurb: string; days: PresetDay[]; order: string[] }

/** Common splits built from the bank. The Arnold split is the seed's own default and is handled apart. */
export const PRESETS: Preset[] = [
  {
    id: 'ppl', name: 'Push / Pull / Legs', blurb: 'Push, pull, legs, twice, then rest',
    days: [
      { key: 'push', name: 'Push', main: ['barbell_bench_press', 'incline_dumbbell_press', 'dumbbell_shoulder_press', 'lateral_raise', 'pec_dec', 'triceps_pushdown', 'overhead_triceps_extension'], extras: ['high_to_low_cable_fly', 'cable_lateral_raise', 'assisted_dip', 'skull_crusher'] },
      { key: 'pull', name: 'Pull', main: ['lat_pulldown', 'seated_row', 'single_arm_dumbbell_row', 'straight_arm_pulldown', 'face_pull', 'rear_delt_fly', 'incline_dumbbell_curl', 'hammer_curl'], extras: ['assisted_pull_up', 'chest_supported_row', 'cable_curl', 'shrug'] },
      { key: 'legs', name: 'Legs', main: ['barbell_back_squat', 'romanian_deadlift', 'leg_press', 'seated_leg_curl', 'leg_extension', 'standing_calf_raise', 'cable_crunch'], extras: ['bulgarian_split_squat', 'hip_thrust', 'hanging_leg_raise', 'seated_calf_raise'] }
    ],
    order: ['push', 'pull', 'legs', 'push', 'pull', 'legs', REST]
  },
  {
    id: 'upper_lower', name: 'Upper / Lower', blurb: 'Upper, lower, rest, twice',
    days: [
      { key: 'upper', name: 'Upper', main: ['barbell_bench_press', 'lat_pulldown', 'dumbbell_shoulder_press', 'seated_row', 'incline_dumbbell_press', 'lateral_raise', 'cable_curl', 'triceps_pushdown'], extras: ['face_pull', 'hammer_curl', 'overhead_triceps_extension', 'pec_dec'] },
      { key: 'lower', name: 'Lower', main: ['barbell_back_squat', 'romanian_deadlift', 'leg_press', 'seated_leg_curl', 'leg_extension', 'standing_calf_raise', 'hanging_leg_raise'], extras: ['hip_thrust', 'bulgarian_split_squat', 'hip_abduction', 'cable_crunch'] }
    ],
    order: ['upper', 'lower', REST, 'upper', 'lower', REST]
  },
  {
    id: 'full_body', name: 'Full body', blurb: 'Two full-body days, a rest after each',
    days: [
      { key: 'a', name: 'Full body A', main: ['barbell_back_squat', 'barbell_bench_press', 'lat_pulldown', 'romanian_deadlift', 'dumbbell_shoulder_press', 'cable_curl', 'triceps_pushdown'], extras: ['standing_calf_raise', 'cable_crunch', 'lateral_raise', 'face_pull'] },
      { key: 'b', name: 'Full body B', main: ['deadlift', 'incline_dumbbell_press', 'seated_row', 'leg_press', 'lateral_raise', 'hammer_curl', 'overhead_triceps_extension'], extras: ['seated_leg_curl', 'hanging_leg_raise', 'rear_delt_fly', 'seated_calf_raise'] }
    ],
    order: ['a', REST, 'b', REST]
  },
  {
    id: 'bro', name: 'Body part split', blurb: 'Chest, back, shoulders, arms, legs, then two rest days',
    days: [
      { key: 'chest', name: 'Chest', main: ['barbell_bench_press', 'incline_dumbbell_press', 'converging_chest_press', 'pec_dec', 'high_to_low_cable_fly', 'low_to_high_cable_fly'], extras: ['flat_dumbbell_press', 'decline_chest_press', 'push_up', 'incline_machine_press'] },
      { key: 'back', name: 'Back', main: ['deadlift', 'lat_pulldown', 'seated_row', 'single_arm_dumbbell_row', 'straight_arm_pulldown', 'chest_supported_row'], extras: ['assisted_pull_up', 'diverging_seated_row', 'shrug', 'back_extension_45'] },
      { key: 'shoulders', name: 'Shoulders', main: ['barbell_overhead_press', 'lateral_raise', 'rear_delt_fly', 'cable_lateral_raise', 'front_raise', 'face_pull', 'shrug'], extras: ['dumbbell_shoulder_press', 'converging_shoulder_press'] },
      { key: 'arms', name: 'Arms', main: ['ez_bar_curl', 'skull_crusher', 'incline_dumbbell_curl', 'triceps_pushdown', 'hammer_curl', 'overhead_triceps_extension', 'wrist_curl'], extras: ['preacher_curl', 'cable_curl', 'reverse_curl', 'assisted_dip'] },
      { key: 'legs', name: 'Legs', main: ['barbell_back_squat', 'leg_press', 'romanian_deadlift', 'leg_extension', 'seated_leg_curl', 'standing_calf_raise', 'hanging_leg_raise'], extras: ['hack_squat', 'walking_lunge', 'hip_thrust', 'seated_calf_raise'] }
    ],
    order: ['chest', 'back', 'shoulders', 'arms', 'legs', REST, REST]
  }
];

/** Templates and rotation for a preset. Ids are fixed per preset, so applying one again replaces its own days. */
export function presetSplit(p: Preset, known: Set<string>): { split: Split; templates: DayTemplate[] } {
  const keep = (ids: string[]) => ids.filter(id => known.has(id));
  const templates = p.days.map(d => ({ id: `preset_${p.id}_${d.key}`, name: d.name, main: keep(d.main).slice(0, MAX_MAIN), extras: keep(d.extras).slice(0, MAX_EXTRAS) }));
  return { split: { name: p.name, days: p.order.map(k => (k === REST ? REST : `preset_${p.id}_${k}`)) }, templates };
}
