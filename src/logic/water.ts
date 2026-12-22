/** Water tracker: counted in glasses, stored in ml (so changing the glass size never rewrites past days). Pure. */
import type { Exercise, WaterTracker } from '../types';
import { cleanNumber } from './validate';
import { REST } from './splits';

/** Goals differ by what the day is: rest, lifting ("training"), or anything else ("default", e.g. cardio only). */
export type WaterDay = keyof WaterTracker['goalGlasses'];

const ML_PER_OZ = 29.5735;
export const DEFAULT_WATER: WaterTracker = { glassMl: 300, barMax: 12, step: 1, goalGlasses: { rest: null, default: null, training: null } };

export const toOz = (ml: number) => Math.round(ml / ML_PER_OZ);
export const toGlasses = (ml: number, w: WaterTracker) => Math.round((ml / w.glassMl) * 10) / 10;

/** Tap + (dir 1) or − (dir −1). Never below zero. */
export function tapWater(ml: number, dir: 1 | -1, w: WaterTracker): number {
  return Math.max(0, Math.round(ml + dir * w.step * w.glassMl));
}

/** What kind of day it is, from its day type and that day's exercises. `null` = not known (nothing logged). */
export function waterDay(dayType: string | null, exerciseIds: string[], exercises: Map<string, Exercise>): WaterDay {
  if (dayType === null) return 'default';
  if (dayType === REST) return 'rest';
  const known = exerciseIds.map(id => exercises.get(id)).filter((e): e is Exercise => !!e);
  return known.length && known.every(e => e.tracking === 'duration_distance') ? 'default' : 'training';
}

/** The day's goal in glasses: its own goal, else the default one, else the daily ml goal in whole glasses. */
export function waterGoal(w: WaterTracker, day: WaterDay, goalMl: number | null): number | null {
  return w.goalGlasses[day] ?? w.goalGlasses.default ?? (goalMl ? Math.max(1, Math.round(goalMl / w.glassMl)) : null);
}

/** Glasses the bar shows. It grows if the goal would not fit, so the marker is always on it. */
export function barGlasses(w: WaterTracker, goal: number | null): number {
  return Math.max(w.barMax, Math.ceil(goal ?? 0));
}

/** How full the i-th glass (from 0) is after `n` glasses, 0 to 1. */
export const glassFill = (n: number, i: number) => Math.min(1, Math.max(0, n - i));
/** Which glass (from 0) meets the goal when it is full. */
export const goalGlass = (goal: number | null) => (goal === null ? null : Math.ceil(goal) - 1);

/** Read a config's "waterTracker" onto the current one. Bad values keep the current setting, with a warning. */
export function parseWater(raw: Record<string, unknown>, current: WaterTracker): { water: WaterTracker; dailyGoalMl: number | null; warnings: string[] } {
  const water: WaterTracker = structuredClone(current);
  const warnings: string[] = [];
  const read = (key: string, v: unknown, kind: 'glassMl' | 'glasses' | 'count', whole = false): number | null => {
    if (v === undefined || v === null) return null;
    const n = cleanNumber(v, kind);
    if (n !== null && n > 0 && (!whole || Number.isInteger(n))) return n;
    warnings.push(`Ignored "waterTracker.${key}": not a usable number.`);
    return null;
  };
  const oz = read('glassOz', raw.glassOz, 'count');
  water.glassMl = read('glassMl', raw.glassMl, 'glassMl') ?? cleanNumber(oz === null ? null : Math.round(oz * ML_PER_OZ), 'glassMl') ?? water.glassMl;
  water.barMax = read('barMax', raw.barMax, 'glasses', true) ?? water.barMax;
  water.step = read('step', raw.step, 'glasses') ?? water.step;
  if (raw.goalGlasses && typeof raw.goalGlasses === 'object' && !Array.isArray(raw.goalGlasses)) {
    const g = raw.goalGlasses as Record<string, unknown>;
    for (const k of ['rest', 'default', 'training'] as const) water.goalGlasses[k] = read(`goalGlasses.${k}`, g[k], 'glasses');
  }
  if (raw.countsShakeWater === true) warnings.push('The water tracker counts only the glasses you tap in, so "countsShakeWater" has no effect.');
  return { water, dailyGoalMl: read('dailyGoalMl', raw.dailyGoalMl, 'count'), warnings };
}
