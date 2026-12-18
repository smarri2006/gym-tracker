import type { Entry, Exercise, FaultReason, SetRow, Session } from '../types';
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

/** Working sets with good reps: faulty sets are left out. Use for records, top sets and prefills. */
export function cleanSets(entry: Entry, ex: Exercise | undefined): SetRow[] {
  return workingSets(entry, ex).filter(s => !s.fault);
}

export const FAULT_LABELS: Record<FaultReason, string> = {
  heavy: 'Weight too heavy', form: 'Form broke down', partial: 'Partial reps', other: 'Other'
};
export const isFaultReason = (v: unknown): v is FaultReason => typeof v === 'string' && v in FAULT_LABELS;

/** Weight × reps. For one-side work this is the volume per side. */
export function entryVolume(entry: Entry, ex: Exercise | undefined): number {
  if (ex?.tracking !== 'weight_reps') return 0;
  return workingSets(entry, ex).reduce((a, s) => a + (s.weight ?? 0) * (s.split ? ((s.split.l ?? 0) + (s.split.r ?? 0)) / 2 : s.reps ?? 0), 0);
}

/** Positive when `a` is the harder weight. Less assistance is harder on assisted exercises. */
export function compareWeight(a: number, b: number, ex: Pick<Exercise, 'tracking'> | undefined): number {
  return ex?.tracking === 'assisted_reps' ? b - a : a - b;
}

export function topSet(entry: Entry, ex: Exercise | undefined): SetRow | null {
  let best: SetRow | null = null;
  for (const s of cleanSets(entry, ex)) {
    const harder = best ? compareWeight(s.weight ?? 0, best.weight ?? 0, ex) : 1;
    if (!best || harder > 0 || (harder === 0 && (s.reps ?? 0) > (best.reps ?? 0))) best = s;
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

/** Give every strength entry `n` empty sets. Only for a session where nothing has been typed or ticked yet. */
export function resizeUnstarted(s: Session, n: number): void {
  if (hasStarted(s)) return;
  for (const e of s.entries) {
    if (e.cardio) continue;
    const split = e.sets.some(x => x.split);
    e.sets = Array.from({ length: n }, () => (split ? { ...emptySet(), split: { l: null, r: null } } : emptySet()));
  }
}

/** Anything typed or ticked, even if it does not count as a logged set yet. */
export function hasStarted(s: Session): boolean {
  return s.entries.some(e =>
    e.sets.some(x => x.done || x.weight !== null || x.reps !== null) || e.warmup?.weight != null || e.warmup?.reps != null ||
    (e.cardio && (e.cardio.done || e.cardio.minutes !== null || e.cardio.distance !== null)));
}

/**
 * Most recent earlier entry for the same exercise within the same gym profile (and variant, if set).
 * `sameGroup` narrows it further, e.g. to one-side entries only.
 */
export function lastEntryFor(
  sessions: Session[], exerciseId: string, profile: string, beforeDate: string, variant: string | undefined,
  exercises: Map<string, Exercise>, sameGroup: (e: Entry) => boolean = () => true
): Entry | null {
  const sorted = sessions.filter(s => s.date < beforeDate && s.profile === profile).sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const s of sorted) {
    for (const e of s.entries) {
      if (e.exerciseId !== exerciseId) continue;
      if ((e.variant || '') !== (variant || '') || !sameGroup(e)) continue;
      const ex = exercises.get(e.exerciseId);
      if (workingSets(e, ex).length > 0 || e.cardio?.done) return e;
    }
  }
  return null;
}
