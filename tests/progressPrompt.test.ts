import { describe, expect, it } from 'vitest';
import { e1rm, progressPrompt, progressSummary, type ProgressContext } from '../src/logic/progressPrompt';
import { defaultSettings } from '../src/logic/config';
import { fmtNum } from '../src/logic/validate';
import { mergeTemplates } from '../src/logic/seedMerge';
import { defaultSplit } from '../src/logic/splits';
import { sidesMode } from '../src/logic/sides';
import type { DietDay, Entry, Session, SetRow } from '../src/types';
import { bank, seed } from './fixtures';

const s = (weight: number | null, reps: number, rir: number | null = 2, extra: Partial<SetRow> = {}): SetRow => ({ weight, reps, rir, done: true, ...extra });
const workout = (date: string, dayType: string, entries: Partial<Entry>[], profile = 'Gym A'): Session => ({
  date, dayType, profile, completed: true, entries: entries.map((e, i) => ({ uid: `${date}-${i}`, exerciseId: 'lat_pulldown', sets: [], ...e }))
});

const settings = {
  ...defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions),
  weightUnit: 'kg' as const, bodyweightUnit: 'kg' as const,
  targets: { calories: 2500, proteinG: 150, waterGoalMl: null },
  diet: { items: [{ id: 'oats', meal: 'breakfast', label: 'Oats', kcal: 2500, proteinG: 150 }], freeEntryMeals: [], supplements: [] },
  weeklyGainThreshold: 0.5
};
const day = (date: string, ate: boolean): DietDay => ({ date, checked: { oats: ate }, free: ate ? {} : { lunch: { text: 'x', kcal: 1200, proteinG: 60 } }, supplements: {}, sittings: {}, waterMl: 0 });

const ctx = (over: Partial<ProgressContext> = {}): ProgressContext => ({
  today: '2026-03-01',
  sessions: [
    workout('2025-10-01', 'chest_back', [{ sets: [s(60, 8)] }]), // older than 12 weeks: only counts as the best ever
    workout('2026-01-20', 'chest_back', [{ sets: [s(50, 10), s(50, 10)] }, { exerciseId: 'single_arm_dumbbell_row', side: 'single', sets: [s(24, 10), s(24, 10, 1, { split: { l: 10, r: 9 }, reps: 9 })] }]),
    workout('2026-01-28', 'chest_back', [{ sets: [s(52.5, 10, 1)] }]),
    workout('2026-02-05', 'chest_back', [{ sets: [s(55, 8, 1), s(57.5, 6, 0, { fault: 'heavy' })] }]),
    workout('2026-02-13', 'chest_back', [{ sets: [s(55, 8, 0)] }, { exerciseId: 'assisted_pull_up', sets: [s(30, 8)] }]),
    workout('2026-02-21', 'legs', [{ exerciseId: 'push_up', sets: [s(null, 15)] }, { exerciseId: 'treadmill', sets: [], cardio: { minutes: 20, distance: 3, avgHr: null, talk: null, done: true } }]),
    workout('2026-02-27', 'chest_back', [{ sets: [s(55, 7, 0)] }]),
    { date: '2026-03-01', dayType: 'legs', profile: 'Gym A', completed: false, entries: [{ uid: 'u', exerciseId: 'leg_press', sets: [{ weight: null, reps: null, rir: null, done: false }] }] }
  ],
  exercises: bank, templates: new Map(mergeTemplates(seed, []).map(t => [t.id, t])), split: defaultSplit(seed),
  regions: seed.regions, windowDays: seed.defaultTargets.windowDays,
  bodyweight: [['2026-01-01', 80], ['2026-01-20', 80.4], ['2026-02-10', 80.9], ['2026-02-20', 81.2], ['2026-02-25', 81.4], ['2026-03-01', 81.5]].map(([date, weight]) => ({ date: date as string, weight: weight as number })),
  diet: new Map([day('2026-02-27', true), day('2026-02-28', false), day('2026-03-01', true)].map(d => [d.date, d])),
  settings, sideMode: id => sidesMode(bank.get(id)),
  ...over
});

describe('progress summary', () => {
  const text = progressSummary(ctx());
  const line = (start: string) => text.split('\n').find(l => l.startsWith(start)) ?? '';

  it('sums up training frequency and the split', () => {
    expect(text).toContain('Date: 2026-03-01. Weights in kg, distances in km. Gender: male.');
    expect(text).toContain('Split: Arnold split, a 8-day rotation: Chest / Back → Legs / Abs →');
    expect(text).toContain('7 workouts logged since 2025-10-01. Last one 2026-02-27 (2 days ago).');
    expect(text).toContain('Workouts per week: 1 over the last 4 weeks, 0.5 over the last 12.');
    expect(text).toContain('Last 4 weeks, workouts per split day: Chest / Back 3, Legs / Abs 1, Arms / Shoulders 0');
    expect(text).toContain('Last 12 weeks: 11 working sets, 1 marked faulty');
  });

  it('gives each exercise its trend, best, effort and stalls, with one-side work apart', () => {
    const lat = line('- Lat Pulldown (Cable):');
    expect(lat).toContain('5 sessions');
    expect(lat).toContain('top set 50×10 (2026-01-20) → 55×7 (2026-02-27)');
    expect(lat).toContain('best ever 60×8 (2025-10-01)');
    expect(lat).toContain('est. 1RM 67 → 68 (+2%)');
    expect(lat).toContain('no new est. 1RM best in the last 3 sessions');
    expect(lat).toContain('last 3: 55×8, 55×8, 55×7');
    expect(lat).toContain('1 faulty set');
    expect(line('- Single-Arm Dumbbell Row (one side, per side):')).toContain('top set 24×10 (2026-01-20)');
    expect(line('- Assisted Pull-Up:')).toContain('assist 30×8');
    expect(line('- Push-Up:')).toContain('BW×15');
    expect(line('- Push-Up:')).toContain('1 set per session');
    expect(lat).toContain('1.4 sets per session');
    expect(text).toContain('- Treadmill: 1 session, 20 min, 3 km');
  });

  it('compares muscle volume with the target ranges', () => {
    expect(text).toMatch(/## Muscle volume: weighted sets in the last 8 days/);
    expect(text).toMatch(/- [^:]+: [\d.]+( \(avg [\d.]+\))?, target \d+–\d+, (under|in range|over)/);
  });

  it('reports the bodyweight trend and diet against targets', () => {
    expect(text).toContain('Latest 81.5 (2026-03-01); 7-day average 81.5. 6 entries since 2026-01-01.');
    expect(text).toMatch(/Trend over the last 3 weeks: \+0\.\d+ per week\./);
    expect(text).toContain('Change in the 7-day average: +1 over 4 weeks.'); // no entry 12 weeks back to compare with
    expect(text).toContain('Weekly gain alert set at 0.5 per week.');
    expect(text).toContain('Targets: 2500 kcal, 150 g protein per day.');
    expect(text).toContain('3 days logged; on those days, average 2067 kcal and 120 g protein.');
    expect(text).toContain('Days at or near target (within 5%): 2 of 3. Current streak: 1 day.');
  });

  it('leaves diet out when it is not tracked, and says when there is nothing yet', () => {
    const off = progressSummary(ctx({ settings: { ...settings, trackDiet: false } }));
    expect(off).not.toContain('## Diet');
    const empty = progressSummary(ctx({ sessions: [], bodyweight: [], diet: new Map() }));
    expect(empty).toContain('No workouts logged yet.');
    expect(empty).toContain('## Bodyweight (kg)\nNot logged.');
    expect(empty).toContain('No days logged.');
    expect(empty).not.toContain('## Exercises');
  });

  it('splits exercises by gym when more than one is used', () => {
    const two = progressSummary(ctx({ sessions: [workout('2026-02-01', 'chest_back', [{ sets: [s(50, 10)] }]), workout('2026-02-02', 'chest_back', [{ sets: [s(40, 10)] }], 'Gym B')] }));
    expect(two).toContain('- Lat Pulldown (Cable) at Gym A:');
    expect(two).toContain('- Lat Pulldown (Cable) at Gym B:');
  });
});

describe('progress prompt', () => {
  it('asks for an overview and tips tied to the numbers, then questions', () => {
    const p = progressPrompt(ctx());
    expect(p).toContain('3-5 practical tips based on my data');
    expect(p).toContain('name the numbers it\'s based on');
    expect(p).toContain('nutrition (calories and protein against my targets)');
    expect(p).toContain('Use only the numbers below');
    expect(p.endsWith(progressSummary(ctx()))).toBe(true);
    expect(progressPrompt(ctx({ settings: { ...settings, trackDiet: false } }))).not.toContain('nutrition');
  });
  it('shows a best only when it beats the latest, and formats whole percentages', () => {
    const flat = progressSummary(ctx({ sessions: [workout('2026-02-01', 'chest_back', [{ sets: [s(50, 10)] }]), workout('2026-02-08', 'chest_back', [{ sets: [s(65, 10)] }])] }));
    expect(flat).toContain('est. 1RM 67 → 87 (+30%)');
    expect(flat).not.toContain('best ever');
    expect(fmtNum(30.0000001, 0)).toBe('30');
    expect(fmtNum(2066.67, 0)).toBe('2067');
    expect(fmtNum(10.04, 1)).toBe('10');
    expect(fmtNum(10.5, 1)).toBe('10.5');
  });
  it('estimates 1RM only where it means something', () => {
    expect(e1rm(s(100, 5))).toBeCloseTo(116.67, 1);
    expect(e1rm(s(100, 25))).toBeNull();
    expect(e1rm(s(null, 10))).toBeNull();
  });
});
