import { describe, expect, it } from 'vitest';
import { advance, closeWorkouts, currentDayType, finishDay, LEFT_AFTER_MS, passRest, skipDay, workoutDay } from '../src/logic/cycle';
import { parseField, cleanNumber, fmtNum } from '../src/logic/validate';
import { movingAverage, weeklyChange } from '../src/logic/bodyweight';
import { setFlags, suggestBump } from '../src/logic/safety';
import { applyConfig, defaultSettings, profileForDate } from '../src/logic/config';
import { mergeExercises, mergeTemplates } from '../src/logic/seedMerge';
import { lastEntryFor, topSet, entryVolume, newEntry, resizeUnstarted } from '../src/logic/sets';
import { DAY_STARTS_AT_HOUR, addDays, calendarDay, today } from '../src/logic/dates';
import sample from '../my-config.example.json';
import { bank, seed, session, set } from './fixtures';

describe('validation', () => {
  it('rejects text, blanks-as-invalid, negatives and error strings', () => {
    expect(parseField('', 'weight')).toBeNull();
    expect(parseField('abc', 'weight')).toBeNaN();
    expect(parseField('#VALUE!', 'reps')).toBeNaN();
    expect(parseField('-5', 'weight')).toBeNaN();
    expect(parseField('8.5', 'reps')).toBeNaN();
    expect(parseField('4', 'rir')).toBeNaN();
    expect(parseField('22.5', 'weight')).toBe(22.5);
    expect(parseField(' 10 ', 'reps')).toBe(10);
    expect(cleanNumber('.', 'weight')).toBeNull();
    expect(cleanNumber(Number.NaN, 'weight')).toBeNull();
  });
  it('formats without trailing zeros', () => {
    expect([52.5, 100, 10.04, 0.25].map(n => fmtNum(n, 2))).toEqual(['52.5', '100', '10.04', '0.25']);
    expect(fmtNum(10.04)).toBe('10');
  });
});

describe('cycle', () => {
  const cycle = seed.cycle;
  it('advances by one on the scheduled day and wraps', () => {
    expect(advance(cycle, { index: 0 }, 'chest_back').index).toBe(1);
    expect(advance(cycle, { index: 7 }, 'rest').index).toBe(0);
  });
  it('jumps past the next occurrence when doing a different day', () => {
    expect(advance(cycle, { index: 0 }, 'arms_shoulders').index).toBe(3);
    expect(advance(cycle, { index: 5 }, 'chest_back').index).toBe(1);
  });
  it('override applies only on its date', () => {
    const st = { index: 0, override: { date: '2026-01-01', dayType: 'legs' } };
    expect(currentDayType(cycle, st, '2026-01-01')).toBe('legs');
    expect(currentDayType(cycle, st, '2026-01-02')).toBe('chest_back');
  });
  it('skips a rest day to the next workout, or back to the workout it replaced', () => {
    expect(skipDay(cycle, { index: 7, since: '2026-01-08' }, '2026-01-08').index).toBe(0);
    expect(skipDay(['a', 'rest', 'rest'], { index: 1 }, '2026-01-08').index).toBe(2);
    expect(skipDay(cycle, { index: 1, override: { date: '2026-01-08', dayType: 'rest' } }, '2026-01-08')).toEqual({ index: 1 });
    expect(skipDay(cycle, { index: 1 }, '2026-01-08').index).toBe(2);
  });
  it('moves on once per finished workout, also after reopening it', () => {
    const once = finishDay(cycle, { index: 0, since: '2026-01-01' }, '2026-01-05', 'chest_back');
    expect(once).toEqual({ index: 1, since: '2026-01-06' });
    expect(finishDay(cycle, once, '2026-01-05', 'chest_back')).toBe(once);
    expect(finishDay(cycle, once, '2026-01-06', 'legs').index).toBe(2);
  });
  it('saves a workout left open when the day ends, only if something was filled in', () => {
    const at = { index: 0, since: '2026-01-03' };
    const day = (date: string, sets: ReturnType<typeof set>[], completed = false) => {
      const s = session(date, [['pec_dec', sets]]);
      return { ...s, completed, entries: s.entries.map(e => ({ ...e, warmup: { weight: null, reps: null } })) };
    };
    const typed = { ...set(20, 8), done: false }, empty = { ...typed, weight: null, reps: null };
    for (const s of [set(20, 8), typed, { ...typed, reps: null }]) {
      const r = closeWorkouts(cycle, at, [day('2026-01-05', [s])], '2026-01-06');
      expect(r.state).toEqual({ index: 1, since: '2026-01-06' });
      expect(r.finished.map(x => [x.date, x.completed])).toEqual([['2026-01-05', true]]);
    }
    expect(closeWorkouts(cycle, at, [day('2026-01-05', [empty])], '2026-02-01')).toEqual({ state: at, finished: [] });
    expect(closeWorkouts(cycle, at, [day('2026-01-05', [set(20, 8)])], '2026-01-05').finished).toEqual([]); // still today
    expect(closeWorkouts(cycle, at, [day('2025-12-01', [set(20, 8)]), day('2026-01-04', [set(20, 8)], true)], '2026-01-06')).toEqual({ state: at, finished: [] });
  });
  it('stays on a workout that is still going past the end of its day', () => {
    const at = { index: 0, since: '2026-01-03' }, now = 1_800_000_000_000;
    const open = (date: string, ago?: number, completed = false) => ({ ...session(date, [['pec_dec', [set(20, 8)]]]), completed, changedAt: ago === undefined ? undefined : now - ago });
    const day = (...list: ReturnType<typeof open>[]) => workoutDay(at, list, '2026-01-06', now);
    expect(day(open('2026-01-05', 60_000))).toBe('2026-01-05');
    expect(day(open('2026-01-05', LEFT_AFTER_MS - 1))).toBe('2026-01-05');
    expect(day(open('2026-01-05', LEFT_AFTER_MS))).toBe('2026-01-06'); // left
    expect(day(open('2026-01-05', -9 * LEFT_AFTER_MS))).toBe('2026-01-06'); // the clock was wrong
    expect(day(open('2026-01-05'))).toBe('2026-01-06'); // from before changes were timed
    expect(day(open('2026-01-05', 60_000, true))).toBe('2026-01-06'); // finished
    expect(day(open('2025-12-20', 60_000))).toBe('2026-01-06'); // an old one, just edited
    expect(day()).toBe('2026-01-06');
  });
  it('saves a reopened workout again without moving on twice', () => {
    const after = { index: 1, since: '2026-01-06' };
    const r = closeWorkouts(cycle, after, [{ ...session('2026-01-05', [['pec_dec', [set(20, 8)]]]), completed: false }], '2026-01-06');
    expect(r.state).toBe(after);
    expect(r.finished).toHaveLength(1);
  });
  it('moves past a rest day by itself once it is over', () => {
    const rest = { index: 7, since: '2026-01-08' };
    expect(passRest(cycle, rest, '2026-01-08').state).toBe(rest);
    expect(passRest(cycle, rest, '2026-01-07').state).toBe(rest); // finished the workout today, rest is tomorrow
    expect(passRest(cycle, rest, '2026-01-09')).toEqual({ state: { index: 0, since: '2026-01-09' }, rested: ['2026-01-08'] });
    expect(passRest(cycle, rest, '2026-01-20')).toEqual({ state: { index: 0, since: '2026-01-09' }, rested: ['2026-01-08'] });
  });
  it('takes one day for each rest day in a row, and never skips a workout', () => {
    const days = ['a', 'rest', 'rest'];
    expect(passRest(days, { index: 1, since: '2026-01-01' }, '2026-01-02')).toEqual({ state: { index: 2, since: '2026-01-02' }, rested: ['2026-01-01'] });
    expect(passRest(days, { index: 1, since: '2026-01-01' }, '2026-01-09')).toEqual({ state: { index: 0, since: '2026-01-03' }, rested: ['2026-01-01', '2026-01-02'] });
    const work = { index: 0, since: '2026-01-01' };
    expect(passRest(days, work, '2026-02-01').state).toBe(work);
    expect(passRest(['rest', 'rest'], { index: 0, since: '2026-01-01' }, '2026-02-01').rested).toHaveLength(2);
  });
  it('keeps the workout next in line after resting instead of it', () => {
    const st = { index: 2, since: '2026-01-03', override: { date: '2026-01-05', dayType: 'rest' } };
    expect(passRest(cycle, st, '2026-01-05').state).toBe(st);
    expect(passRest(cycle, st, '2026-01-06')).toEqual({ state: { index: 2, since: '2026-01-03' }, rested: ['2026-01-05'] });
    const trained = { ...st, override: { date: '2026-01-05', dayType: 'legs' } };
    expect(passRest(cycle, trained, '2026-01-06').rested).toEqual([]);
  });
});

describe('config', () => {
  const base = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);
  it('applies sample config', () => {
    const r = applyConfig(base, sample);
    expect(r.settings.targets.calories).toBe(2000);
    expect(r.settings.gymProfiles).toEqual(['Gym A', 'Gym B']);
    expect(r.settings.activeProfile).toBe('Gym A');
    expect(r.settings.safetyCues.repCap).toBe(12);
    expect(r.settings.bodyweightUnit).toBe('kg');
  });
  it('starts new installs with nothing personal filled in', () => {
    expect(base.targets).toEqual({ calories: null, proteinG: null, waterGoalMl: null });
    expect(base.diet.items).toEqual([]);
  });
  it('profileForDate uses first matching rule', () => {
    const rules = [{ until: '2025-01-31', profile: 'A' }, { from: '2025-03-01', profile: 'B' }];
    expect(profileForDate('2025-01-31', rules)).toBe('A');
    expect(profileForDate('2025-02-15', rules)).toBeUndefined();
    expect(profileForDate('2025-03-01', rules)).toBe('B');
  });
});

describe('seed merge', () => {
  it('keeps user edits, favorites and customs; adds new entries', () => {
    const stored = [
      { ...bank.get('pec_dec')!, tip: 'mine', userEdited: true },
      { ...bank.get('lat_pulldown')!, tip: 'old', favorite: true },
      { id: 'custom_x', name: 'X', group: 'core', equipment: 'cable', tracking: 'weight_reps' as const, strain: 'low' as const, muscles: { abs: 1 }, tip: '', custom: true }
    ];
    const out = mergeExercises(seed, stored);
    expect(out.find(e => e.id === 'pec_dec')!.tip).toBe('mine');
    const lp = out.find(e => e.id === 'lat_pulldown')!;
    expect(lp.favorite).toBe(true);
    expect(lp.tip).toBe(bank.get('lat_pulldown')!.tip);
    expect(out.some(e => e.id === 'custom_x')).toBe(true);
    expect(out.length).toBe(seed.exercises.length + 1);
  });
  it('does not overwrite edited templates', () => {
    const t = mergeTemplates(seed, [{ id: 'legs', name: 'Legs', main: ['hack_squat'], extras: [] }]);
    expect(t.find(x => x.id === 'legs')!.main).toEqual(['hack_squat']);
    expect(t.length).toBe(Object.keys(seed.dayTypes).length);
  });
});

describe('sets', () => {
  const sessions = [
    session('2026-01-01', [['pec_dec', [set(30, 10), set(35, 8)]]], 'Gym A'),
    session('2026-01-02', [['pec_dec', [set(60, 10)]]], 'Gym B'),
    session('2026-01-03', [['pec_dec', [set(32, 10)]]], 'Gym A')
  ];
  it('prefills only from the same profile', () => {
    expect(lastEntryFor(sessions, 'pec_dec', 'Gym A', '2026-01-05', undefined, bank)?.sets[0].weight).toBe(32);
    expect(lastEntryFor(sessions, 'pec_dec', 'Gym B', '2026-01-05', undefined, bank)?.sets[0].weight).toBe(60);
    expect(lastEntryFor(sessions, 'pec_dec', 'Gym A', '2026-01-02', undefined, bank)?.sets[0].weight).toBe(30);
  });
  it('starts new exercises with the chosen number of sets', () => {
    const ex = bank.get('pec_dec')!;
    expect(newEntry(ex).sets).toHaveLength(3);
    expect(newEntry(ex, false, 2).sets).toHaveLength(2);
    expect(defaultSettings({}, []).defaultSets).toBe(3);
  });
  it("resizes today's sets only while nothing is logged", () => {
    const fresh = session('2026-01-09', [['pec_dec', [set(null, null, false), set(null, null, false), set(null, null, false)]]]);
    fresh.entries[0].warmup = { weight: null, reps: null };
    resizeUnstarted(fresh, 2);
    expect(fresh.entries[0].sets).toHaveLength(2);
    const started = session('2026-01-09', [['pec_dec', [set(30, 10), set(null, null, false), set(null, null, false)]]]);
    resizeUnstarted(started, 2);
    expect(started.entries[0].sets).toHaveLength(3);
  });
  it('top set and volume', () => {
    const e = sessions[0].entries[0];
    expect(topSet(e, bank.get('pec_dec'))).toMatchObject({ weight: 35, reps: 8 });
    expect(entryVolume(e, bank.get('pec_dec'))).toBe(300 + 280);
  });
});

describe('safety cues', () => {
  const on = { enabled: true, repCap: 8, flagRirZero: true, breathingReminder: true, suggestWeightBumpWhenAllSetsHitCap: true };
  it('flags over cap and RIR 0 only when enabled', () => {
    expect(setFlags(set(20, 9, true, 0), on)).toEqual({ overCap: true, rirZero: true });
    expect(setFlags(set(20, 9, true, 0), { ...on, enabled: false })).toEqual({ overCap: false, rirZero: false });
  });
  it('suggests bump when all sets hit cap', () => {
    const ex = bank.get('pec_dec');
    expect(suggestBump([set(20, 8), set(20, 8)], ex, on)).toBe(true);
    expect(suggestBump([set(20, 8), set(20, 7)], ex, on)).toBe(false);
    expect(suggestBump([set(20, 8), set(20, 8)], ex, { ...on, enabled: false })).toBe(false);
  });
});

describe('bodyweight', () => {
  it('moving average and weekly change', () => {
    const entries = Array.from({ length: 14 }, (_, i) => ({ date: addDays('2026-01-01', i), weight: 70 + i * 0.1 }));
    const ma = movingAverage(entries);
    expect(ma[6].avg).toBeCloseTo(70.3, 5);
    expect(weeklyChange(entries, '2026-01-14')).toBeCloseTo(0.7, 5);
    expect(weeklyChange(entries.slice(0, 2), '2026-01-02')).toBeNull();
  });
});

describe('app day', () => {
  it('starts at 3 am local time', () => {
    expect(DAY_STARTS_AT_HOUR).toBe(3);
    expect(today(new Date(2026, 11, 21, 23, 50))).toBe('2026-12-21');
    expect(today(new Date(2026, 11, 22, 0, 30))).toBe('2026-12-21');
    expect(today(new Date(2026, 11, 22, 2, 59, 59))).toBe('2026-12-21');
    expect(today(new Date(2026, 11, 22, 3, 0))).toBe('2026-12-22');
    expect(today(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31'); // across a year
    expect(today(new Date(2026, 2, 1, 2, 0))).toBe('2026-02-28'); // across a month
  });
  it('but the diet day starts at midnight', () => {
    expect(calendarDay(new Date(2026, 11, 21, 23, 59, 59))).toBe('2026-12-21');
    expect(calendarDay(new Date(2026, 11, 22, 0, 0))).toBe('2026-12-22');
    expect(calendarDay(new Date(2027, 0, 1, 1, 0))).toBe('2027-01-01');
  });
});
