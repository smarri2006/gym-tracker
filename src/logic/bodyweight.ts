import type { BodyweightEntry } from '../types';
import { addDays, daysBetween } from './dates';

/** Trailing 7-calendar-day average for each entry date (uses entries within the 7 days ending that date). */
export function movingAverage(entries: BodyweightEntry[], days = 7): { date: string; avg: number }[] {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1));
  return sorted.map(e => {
    const start = addDays(e.date, -(days - 1));
    const win = sorted.filter(x => x.date >= start && x.date <= e.date);
    return { date: e.date, avg: win.reduce((a, x) => a + x.weight, 0) / win.length };
  });
}

/** Least-squares slope in weight units per day, over entries in the last `spanDays`. */
export function trendSlope(entries: BodyweightEntry[], endDate: string, spanDays = 21): number | null {
  const start = addDays(endDate, -(spanDays - 1));
  const pts = entries.filter(e => e.date >= start && e.date <= endDate).map(e => ({ x: daysBetween(start, e.date), y: e.weight }));
  if (pts.length < 3) return null;
  const xs = pts.map(p => p.x);
  if (Math.max(...xs) - Math.min(...xs) < 6) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / pts.length;
  const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  let num = 0, den = 0;
  for (const p of pts) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
  return den === 0 ? null : num / den;
}

export function weeklyChange(entries: BodyweightEntry[], endDate: string): number | null {
  const s = trendSlope(entries, endDate);
  return s === null ? null : s * 7;
}
