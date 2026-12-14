import type { Entry, Exercise, SetRow, Session } from '../types';
import { isValidNumber } from './validate';

/** A working set counts once it is marked done and has valid numbers for its tracking type. */
export function isWorkingSet(set: SetRow, ex: Pick<Exercise, 'tracking'> | undefined): boolean {
  if (!set.done) return false;
  if (!isValidNumber(set.reps, 'reps')) return false;
  const tracking = ex?.tracking ?? 'weight_reps';
  if (tracking === 'weight_reps') return isValidNumber(set.weight, 'weight');
  if (set.weight !== null && !isValidNumber(set.weight, 'weight')) return false;
  return true;
}

export function workingSets(entry: Entry, ex: Exercise | undefined): SetRow[] {
  return entry.sets.filter(s => isWorkingSet(s, ex));
}

export function entryVolume(entry: Entry, ex: Exercise | undefined): number {
  if (ex?.tracking !== 'weight_reps') return 0;
  return workingSets(entry, ex).reduce((a, s) => a + (s.weight ?? 0) * (s.reps ?? 0), 0);
}

export function topSet(entry: Entry, ex: Exercise | undefined): SetRow | null {
  let best: SetRow | null = null;
  for (const s of workingSets(entry, ex)) {
    if (!best || (s.weight ?? 0) > (best.weight ?? 0) || ((s.weight ?? 0) === (best.weight ?? 0) && (s.reps ?? 0) > (best.reps ?? 0))) best = s;
  }
  return best;
}

export function emptySet(): SetRow { return { weight: null, reps: null, rir: null, done: false }; }

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function newEntry(ex: Exercise, extra = false, nSets = 3): Entry {
  if (ex.tracking === 'duration_distance') {
    return { uid: uid(), exerciseId: ex.id, sets: [], extra, cardio: { minutes: null, distance: null, avgHr: null, talk: null, done: false } };
  }
  return { uid: uid(), exerciseId: ex.id, sets: Array.from({ length: nSets }, emptySet), warmup: { weight: null, reps: null }, extra };
}

/** Most recent earlier entry for the same exercise within the same gym profile (and variant, if set). */
export function lastEntryFor(
  sessions: Session[], exerciseId: string, profile: string, beforeDate: string, variant: string | undefined,
  exercises: Map<string, Exercise>
): Entry | null {
  const sorted = sessions.filter(s => s.date < beforeDate && s.profile === profile).sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const s of sorted) {
    for (const e of s.entries) {
      if (e.exerciseId !== exerciseId) continue;
      if ((e.variant || '') !== (variant || '')) continue;
      const ex = exercises.get(e.exerciseId);
      if (workingSets(e, ex).length > 0 || e.cardio?.done) return e;
    }
  }
  return null;
}
