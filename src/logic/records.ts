import type { Entry, Exercise, Session, SetRow } from '../types';
import { cleanSets, compareWeight } from './sets';

export interface SetRecord { kind: 'weight' | 'reps'; previous: number }

/** Sets from earlier sessions that this entry can fairly be compared with. */
export function priorSets(
  sessions: Session[], entry: Entry, session: Pick<Session, 'date' | 'profile'>, ex: Exercise, sameGroup: (e: Entry) => boolean
): SetRow[] {
  return sessions
    .filter(s => s.date < session.date && s.profile === session.profile)
    .flatMap(s => s.entries)
    .filter(e => e.exerciseId === entry.exerciseId && (e.variant || '') === (entry.variant || '') && sameGroup(e))
    .flatMap(e => cleanSets(e, ex));
}

/**
 * Records per set index. A set is a record when it beats every earlier comparable set, including
 * earlier sets today: either on weight, or on reps at a weight used before. The first
 * session of an exercise only sets the baseline. Faulty sets are never records.
 */
export function entryRecords(entry: Entry, ex: Exercise, prior: SetRow[]): (SetRecord | null)[] {
  const seen = [...prior];
  return entry.sets.map(set => {
    if (!prior.length || !cleanSets({ ...entry, sets: [set] }, ex).length) return null;
    const weight = set.weight ?? 0, reps = set.reps ?? 0;
    const best = seen.reduce((b, s) => (compareWeight(s.weight ?? 0, b, ex) > 0 ? s.weight ?? 0 : b), seen[0].weight ?? 0);
    const atThisWeight = Math.max(0, ...seen.filter(s => (s.weight ?? 0) === weight).map(s => s.reps ?? 0));
    const mostReps = Math.max(0, ...seen.filter(s => compareWeight(s.weight ?? 0, weight, ex) >= 0).map(s => s.reps ?? 0));
    seen.push(set);
    if (compareWeight(weight, best, ex) > 0) return { kind: 'weight', previous: best };
    if (atThisWeight && reps > mostReps) return { kind: 'reps', previous: atThisWeight };
    return null;
  });
}
