import { describe, expect, it } from 'vitest';
import { advance, currentDayType } from '../src/logic/cycle';
import { parseField, cleanNumber, fmtNum } from '../src/logic/validate';
import { dietTotals, emptyDietDay, overSittings, streak, mostFlexibleItem } from '../src/logic/diet';
import { movingAverage, weeklyChange } from '../src/logic/bodyweight';
import { setFlags, suggestBump } from '../src/logic/safety';
import { applyConfig, defaultSettings, profileForDate } from '../src/logic/config';
import { mergeExercises, mergeTemplates } from '../src/logic/seedMerge';
import { lastEntryFor, topSet, entryVolume, newEntry, resizeUnstarted } from '../src/logic/sets';
import { DAY_STARTS_AT_HOUR, addDays, today } from '../src/logic/dates';
import sample from '../data/sample-config.json';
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
});

describe('config', () => {
  const base = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);
  it('applies sample config', () => {
    const r = applyConfig(base, sample);
    expect(r.settings.targets.calories).toBe(2000);
    expect(r.settings.gymProfiles).toEqual(['Gym A', 'Gym B']);
    expect(r.settings.activeProfile).toBe('Gym A');
    expect(r.settings.diet.items[2].maxPerSitting?.amount).toBe(10);
    expect(r.settings.safetyCues.repCap).toBe(12);
    expect(r.settings.bodyweightUnit).toBe('kg');
  });
  it('ignores junk values', () => {
    const r = applyConfig(base, { targets: { calories: 'lots', proteinG: -3 } });
    expect(r.settings.targets.calories).toBeNull();
    expect(r.settings.targets.proteinG).toBeNull();
    expect(() => applyConfig(base, [])).toThrow();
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

describe('diet', () => {
  const settings = { targets: { calories: 1000, proteinG: 40, waterGoalMl: null }, diet: { items: sample.dietChecklist.items as any, freeEntryMeals: [], supplements: [] } };
  it('totals checked items plus free entries', () => {
    const d = emptyDietDay('2026-01-01');
    d.checked = { eggs: true, rice: true };
    d.free = { lunch: { text: 'x', kcal: 250, proteinG: 15 } };
    expect(dietTotals(d, settings.diet.items)).toEqual({ kcal: 950, proteinG: 45 });
  });
  it('warns on sittings over the cap', () => {
    const d = emptyDietDay('2026-01-01');
    d.sittings = { almonds: [8, 12] };
    expect(overSittings(d, settings.diet.items).map(x => x.amount)).toEqual([12]);
  });
  it('counts a streak of qualifying days', () => {
    const days = new Map();
    for (const iso of ['2026-01-08', '2026-01-09']) {
      const d = emptyDietDay(iso); d.checked = { eggs: true, rice: true, milk: true, fruit: true }; days.set(iso, d);
    }
    expect(streak(days, settings, '2026-01-10')).toBe(2);
    expect(streak(days, settings, '2026-01-12')).toBe(0);
  });
  it('picks the most flexible item', () => {
    expect(mostFlexibleItem(settings.diet.items)?.id).toBe('fruit');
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
});
