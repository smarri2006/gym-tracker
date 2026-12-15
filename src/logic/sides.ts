import type { Entry, Exercise, ExercisePrefs, Session, SetRow, SidesMode } from '../types';
import { isValidNumber } from './validate';

export type SideGroup = 'both' | 'single';

/** How an exercise can be done: the user's own choice wins over the bank's default. */
export function sidesMode(ex: Pick<Exercise, 'sides'> | undefined, prefs?: ExercisePrefs): SidesMode {
  return prefs?.sides ?? ex?.sides ?? 'both';
}

/**
 * Which history an entry belongs to. One-side work is only ever compared with one-side work.
 * Older entries have no side marked: they count as one-side only for exercises always done that way.
 */
export function sideGroup(entry: Pick<Entry, 'side'>, mode: SidesMode): SideGroup {
  return entry.side ?? (mode === 'single' ? 'single' : 'both');
}

/** The side to start a new entry with: the last one chosen for this exercise, else both. */
export function defaultSide(sessions: Session[], exerciseId: string, mode: SidesMode): Entry['side'] {
  if (mode === 'both') return undefined;
  if (mode === 'single') return 'single';
  let date = '', side: Entry['side'];
  for (const s of sessions) {
    if (s.date < date) continue;
    for (const e of s.entries) if (e.exerciseId === exerciseId && e.side) { side = e.side; date = s.date; }
  }
  return side ?? 'both';
}

// ---------- separate left / right reps ----------
/** A split set's `reps` is the lower of the two sides, so caps, records and history never overstate it. */
export function setSplitReps(set: SetRow, side: 'l' | 'r', reps: number | null): void {
  set.split = { l: null, r: null, ...set.split, [side]: reps };
  const filled = [set.split.l, set.split.r].filter((n): n is number => isValidNumber(n, 'reps'));
  set.reps = filled.length ? Math.min(...filled) : null;
}

export function isSplit(entry: Entry): boolean { return entry.sets.some(s => s.split); }

export function splitEntry(entry: Entry): void {
  for (const s of entry.sets) s.split ??= { l: s.reps, r: s.reps };
}
export function unsplitEntry(entry: Entry): void { for (const s of entry.sets) delete s.split; }

/** True when merging left and right back together would lose a difference. */
export function splitDiffers(entry: Entry): boolean {
  return entry.sets.some(s => s.split && s.split.l !== s.split.r);
}

export function fmtReps(set: SetRow): string {
  if (!set.split || set.split.l === set.split.r) return String(set.reps ?? '–');
  return `${set.split.l ?? '–'}/${set.split.r ?? '–'}`;
}

/** Short tag for history lists. Empty when the side was never recorded or goes without saying. */
export function sideLabel(entry: Pick<Entry, 'side'>, mode: SidesMode): string {
  if (mode === 'single' && entry.side !== 'both') return '';
  return entry.side === 'single' ? 'one side' : entry.side === 'both' ? 'both sides' : '';
}
