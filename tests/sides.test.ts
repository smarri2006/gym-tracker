import { describe, expect, it } from 'vitest';
import type { Entry, Session } from '../src/types';
import { defaultSide, fmtReps, setSplitReps, sideGroup, sideLabel, sidesMode, splitDiffers, splitEntry, unsplitEntry } from '../src/logic/sides';
import { entryRecords, priorSets } from '../src/logic/records';
import { entryVolume, hasStarted, lastEntryFor, topSet, workingSets } from '../src/logic/sets';
import { scoreRegions } from '../src/logic/scoring';
import { setFlags } from '../src/logic/safety';
import { mergeTemplates } from '../src/logic/seedMerge';
import { bank, seed, session, set } from './fixtures';

const withSide = (s: Session, side: Entry['side']): Session => ({ ...s, entries: s.entries.map(e => ({ ...e, side })) });
const ext = bank.get('leg_extension')!;
const group = (want: 'both' | 'single') => (e: Entry) => sideGroup(e, 'either') === want;

describe('sides', () => {
  const sessions = [
    session('2026-01-01', [['leg_extension', [set(100, 10)]]]),
    withSide(session('2026-01-02', [['leg_extension', [set(50, 10)]]]), 'single'),
    withSide(session('2026-01-03', [['leg_extension', [set(110, 10)]]]), 'both')
  ];
  it('user choice overrides the bank default', () => {
    expect(sidesMode(ext)).toBe('either');
    expect(sidesMode(ext, { sides: 'single' })).toBe('single');
    expect(sidesMode(bank.get('barbell_bench_press'))).toBe('both');
  });
  it('only offers one-side logging where it makes sense', () => {
    for (const e of seed.exercises) if (['barbell', 'ez_bar', 'cardio'].includes(e.equipment)) expect(e.sides).toBeUndefined();
  });
  it('keeps one-side and both-side history apart', () => {
    const last = (g: 'both' | 'single', before = '2026-02-01') => lastEntryFor(sessions, 'leg_extension', 'Gym A', before, undefined, bank, group(g));
    expect(last('single')?.sets[0].weight).toBe(50);
    expect(last('both')?.sets[0].weight).toBe(110);
    expect(last('both', '2026-01-03')?.sets[0].weight).toBe(100); // unmarked history
    expect(last('single', '2026-01-02')).toBeNull();
  });
  it('remembers the last side chosen', () => {
    expect(defaultSide([], 'leg_extension', 'either')).toBe('both');
    expect(defaultSide(sessions.slice(0, 2), 'leg_extension', 'either')).toBe('single');
    expect(defaultSide([...sessions].reverse(), 'leg_extension', 'either')).toBe('both');
    expect(defaultSide(sessions, 'leg_extension', 'both')).toBeUndefined();
  });
  it('labels only what was recorded', () => {
    expect(sideLabel({}, 'either')).toBe('');
    expect(sideLabel({ side: 'single' }, 'either')).toBe('one side');
    expect(sideLabel({ side: 'single' }, 'single')).toBe('');
  });
  it('splits into left and right, storing the lower as reps', () => {
    const e = { ...sessions[1].entries[0], sets: [set(50, 10)] };
    splitEntry(e);
    expect(fmtReps(e.sets[0])).toBe('10');
    setSplitReps(e.sets[0], 'r', 8);
    expect(e.sets[0]).toMatchObject({ reps: 8, split: { l: 10, r: 8 } });
    expect(fmtReps(e.sets[0])).toBe('10/8');
    expect(splitDiffers(e)).toBe(true);
    expect(entryVolume(e, ext)).toBe(450);
    expect(setFlags(e.sets[0], { enabled: true, repCap: 9, flagRirZero: true, breathingReminder: true, suggestWeightBumpWhenAllSetsHitCap: true }).overCap).toBe(true);
    unsplitEntry(e);
    expect(e.sets[0]).toEqual(set(50, 8));
  });
  it('accepts a set done on one side only, never an empty one', () => {
    const s = set(50, null);
    setSplitReps(s, 'l', 12);
    expect(s.reps).toBe(12);
    setSplitReps(s, 'l', null);
    expect(s.reps).toBeNull();
    expect(workingSets({ uid: 'x', exerciseId: 'leg_extension', sets: [s] }, ext)).toHaveLength(0);
  });
  it('counts left plus right as one set on the muscle map', () => {
    const score = (s: Session) => scoreRegions([s], bank, '2026-01-03', 8).quads.score;
    expect(score(sessions[1])).toBe(score(sessions[2]));
  });
});

describe('records', () => {
  const past = [session('2026-01-01', [['leg_extension', [set(100, 10), set(90, 12)]]])];
  const now = (...sets: ReturnType<typeof set>[]) => session('2026-01-05', [['leg_extension', sets]]);
  const run = (s: Session, sessions = past) =>
    entryRecords(s.entries[0], ext, priorSets([...sessions, s], s.entries[0], s, ext, group(sideGroup(s.entries[0], 'either'))));

  it('flags a heavier weight, then compares later sets with it', () => {
    expect(run(now(set(105, 5), set(105, 5), set(105, 6)))).toEqual([{ kind: 'weight', previous: 100 }, null, { kind: 'reps', previous: 5 }]);
  });
  it('flags more reps at a weight used before', () => {
    expect(run(now(set(100, 11), set(90, 11)))).toEqual([{ kind: 'reps', previous: 10 }, null]);
  });
  it('does not flag a new lighter weight, unticked sets or a first session', () => {
    expect(run(now(set(95, 10), set(200, 10, false)))).toEqual([null, null]);
    expect(run(now(set(100, 10), set(110, 10)), [])).toEqual([null, null]);
  });
  it('stays within the same side, gym and earlier dates', () => {
    expect(run(withSide(now(set(105, 5)), 'single'))).toEqual([null]);
    expect(run({ ...now(set(105, 5)), profile: 'Gym B' })).toEqual([null]);
    expect(run(now(set(105, 5)), [...past, session('2026-01-09', [['leg_extension', [set(200, 5)]]])])).toEqual([{ kind: 'weight', previous: 100 }]);
  });
  it('treats less assistance as better', () => {
    const pull = bank.get('assisted_pull_up')!;
    const s = session('2026-01-05', [['assisted_pull_up', [set(40, 8), set(60, 8)]]]);
    expect(entryRecords(s.entries[0], pull, [set(50, 8)])).toEqual([{ kind: 'weight', previous: 50 }, null]);
    expect(topSet(s.entries[0], pull)?.weight).toBe(40);
  });
});

describe('workout state and day names', () => {
  it('starts once something is typed or ticked', () => {
    const empty = { ...session('2026-01-01', [['leg_extension', [set(null, null, false, null)]]]) };
    empty.entries[0].warmup = { weight: null, reps: null };
    expect(hasStarted(empty)).toBe(false);
    empty.entries[0].sets[0].weight = 20;
    expect(hasStarted(empty)).toBe(true);
  });
  it('renames the stored default day but not a custom name', () => {
    const name = (n: string) => mergeTemplates(seed, [{ id: 'legs', name: n, main: ['hack_squat'], extras: [] }]).find(t => t.id === 'legs')!;
    expect(name('Legs')).toMatchObject({ name: 'Legs / Abs', main: ['hack_squat'] });
    expect(name('Lower body').name).toBe('Lower body');
  });
});
