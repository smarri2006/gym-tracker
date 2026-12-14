import seedJson from '../data/seed.json';
import type { Exercise, Seed, Session, SetRow } from '../src/types';

export const seed = seedJson as unknown as Seed;
export const bank = new Map<string, Exercise>(seed.exercises.map(e => [e.id, e as Exercise]));

export const set = (weight: number | null, reps: number | null, done = true, rir: number | null = 2): SetRow => ({ weight, reps, rir, done });

export function session(date: string, entries: [string, SetRow[]][], profile = 'Gym A'): Session {
  return {
    date, dayType: 'chest_back', profile, completed: true,
    entries: entries.map(([exerciseId, sets], i) => ({ uid: `${date}-${i}`, exerciseId, sets, warmup: { weight: 20, reps: 10 } }))
  };
}
