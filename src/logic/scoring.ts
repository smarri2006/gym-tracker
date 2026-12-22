import type { Exercise, Region, Session } from '../types';
import { addDays } from './dates';
import { workingSets } from './sets';

export interface Contribution { exerciseId: string; date: string; sets: number; weight: number; score: number }
export interface RegionScore { score: number; contributions: Contribution[] }

/** Dates included in the rolling window ending on `endDate` (inclusive), `days` long. */
export function windowStart(endDate: string, days: number): string { return addDays(endDate, -(days - 1)); }

/**
 * Score per region = sum over working sets (warmups excluded) of the exercise's
 * muscle weight for that region, over sessions in the rolling window.
 */
export function scoreRegions(
  sessions: Session[], exercises: Map<string, Exercise>, endDate: string, days: number
): Record<string, RegionScore> {
  const start = windowStart(endDate, days);
  const out: Record<string, RegionScore> = {};
  for (const s of sessions) {
    if (s.date < start || s.date > endDate) continue;
    for (const e of s.entries) {
      const ex = exercises.get(e.exerciseId);
      if (!ex) continue;
      const n = workingSets(e, ex).length;
      if (!n) continue;
      for (const [region, w] of Object.entries(ex.muscles)) {
        if (!(w > 0)) continue;
        const r = (out[region] ??= { score: 0, contributions: [] });
        r.score += n * w;
        r.contributions.push({ exerciseId: ex.id, date: s.date, sets: n, weight: w, score: n * w });
      }
    }
  }
  return out;
}

export type RangeStatus = 'under' | 'in' | 'over' | 'neutral';

export function regionStatus(score: number, range: [number, number] | undefined, optional: boolean): RangeStatus {
  if (optional && score === 0) return 'neutral';
  if (!range) return 'neutral';
  if (score < range[0]) return 'under';
  if (score > range[1]) return 'over';
  return 'in';
}

export interface GapAlert { regionId: string; regionName: string; score: number; min: number; suggestion?: Exercise }

export function gapAlerts(
  regions: Region[], scores: Record<string, RegionScore>, ranges: Record<string, [number, number]>,
  optional: string[], bank: Exercise[], preferIds: string[] = [], knownIds?: Set<string>
): GapAlert[] {
  const alerts: GapAlert[] = [];
  for (const r of regions) {
    if (optional.includes(r.id)) continue;
    const range = ranges[r.id];
    const score = scores[r.id]?.score ?? 0;
    if (!range || score >= range[0]) continue;
    alerts.push({ regionId: r.id, regionName: r.name, score, min: range[0], suggestion: suggestFor(r.id, bank, preferIds, knownIds) });
  }
  return alerts.sort((a, b) => (a.score - a.min) - (b.score - b.min));
}

/** Best exercise to swap in for a region: primary for it; prefer listed ids, then favorites, then ones the user already does, then low strain. */
export function suggestFor(regionId: string, bank: Exercise[], preferIds: string[] = [], knownIds?: Set<string>): Exercise | undefined {
  const cands = bank.filter(e => !e.oneOff && (e.muscles[regionId] ?? 0) >= 1);
  const rank = (e: Exercise) =>
    (preferIds.includes(e.id) ? 0 : 10) + (e.favorite ? 0 : 5) + (knownIds?.has(e.id) ? 0 : 3) + (e.strain === 'low' ? 0 : e.strain === 'moderate' ? 1 : 2);
  return cands.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))[0];
}

/** Programmed (template main) exercises with no working sets ever logged. */
export function neverLogged(templateIds: string[], sessions: Session[], exercises: Map<string, Exercise>): string[] {
  const logged = new Set<string>();
  for (const s of sessions) for (const e of s.entries) {
    const ex = exercises.get(e.exerciseId);
    if (workingSets(e, ex).length > 0 || e.cardio?.done) logged.add(e.exerciseId);
  }
  return [...new Set(templateIds)].filter(id => !logged.has(id));
}
