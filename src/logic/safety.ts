import type { Exercise, SafetyCues, SetRow } from '../types';
import { isWorkingSet } from './sets';

export interface SetFlags { overCap: boolean; rirZero: boolean }

export function setFlags(set: SetRow, cues: SafetyCues): SetFlags {
  if (!cues.enabled) return { overCap: false, rirZero: false };
  return {
    overCap: Math.max(set.reps ?? 0, set.split?.l ?? 0, set.split?.r ?? 0) > cues.repCap,
    rirZero: cues.flagRirZero && set.rir === 0
  };
}

/** True when safety cues are on, bump suggestions are on, and every set was a clean working set at the rep cap. */
export function suggestBump(sets: SetRow[], ex: Exercise | undefined, cues: SafetyCues): boolean {
  if (!cues.enabled || !cues.suggestWeightBumpWhenAllSetsHitCap) return false;
  if (ex?.tracking === 'duration_distance') return false;
  const ws = sets.filter(s => isWorkingSet(s, ex));
  return ws.length > 0 && ws.length === sets.length && ws.every(s => !s.fault && (s.reps ?? 0) >= cues.repCap);
}
