import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyConfig, defaultSettings } from '../src/logic/config';
import { ConfigError, configProblems } from '../src/logic/configSchema';
import sample from '../my-config.example.json';
import { seed } from './fixtures';

const base = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);
const items = (...list: unknown[]) => ({ dietChecklist: { items: list } });
const ok = { id: 'a', label: 'A', kcal: 10, proteinG: 1 };

describe('config schema', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('accepts the example, an empty config, and null for anything optional', () => {
    expect(configProblems(sample)).toEqual([]);
    expect(configProblems({})).toEqual([]);
    expect(configProblems({ gender: null, targets: { calories: null }, waterTracker: null, dietChecklist: { items: [{ ...ok, optional: null, maxPerSitting: null }] } })).toEqual([]);
  });
  it('fills in defaults for missing optional fields', () => {
    const r = applyConfig(base, items(ok, { id: 'b', type: 'counter', label: 'B', perUnit: { kcal: 5.5, proteinG: 0.2 } })).settings;
    expect(r.diet).toEqual({
      items: [
        { id: 'a', type: 'check', label: 'A', meal: 'other', kcal: 10, proteinG: 1 },
        { id: 'b', type: 'counter', label: 'B', meal: 'other', unit: 'piece', step: 1, perUnit: { kcal: 5.5, proteinG: 0.2 }, suggestedDaily: null }
      ],
      supplements: []
    });
    expect(r.targets).toEqual(base.targets);
  });
  it('still reads older configs that list free entry meals', () => {
    expect(applyConfig(base, { dietChecklist: { items: [ok], freeEntryMeals: ['lunch'] } }).settings.diet).toEqual({ items: [{ ...ok, type: 'check', meal: 'other' }], supplements: [] });
  });
  it('names each field that is wrong', () => {
    expect(configProblems({ targets: { calories: 'lots', proteinG: -3 } })).toEqual([
      'targets.calories should be a number from 0 to 10000.', 'targets.proteinG should be a number from 0 to 1000.'
    ]);
    expect(configProblems(items({ id: 'nuts', type: 'counter', label: 'Nuts', perUnit: { kcal: 'x' }, step: 0.5 }))).toEqual([
      'dietChecklist.items "nuts": step should be a whole number above 0, up to 10000.',
      'dietChecklist.items "nuts": perUnit.kcal should be a number from 0 to 10000.',
      'dietChecklist.items "nuts": perUnit.proteinG is missing.'
    ]);
    expect(configProblems(items({ label: 'A', kcal: 1, proteinG: 1 }, { ...ok, type: 'slider' }, { ...ok, optional: 'yes' }))).toEqual([
      'dietChecklist.items #1: id is missing.',
      'dietChecklist.items "a": type should be "check" or "counter".',
      'dietChecklist.items "a": optional should be true or false.',
      'dietChecklist.items has the id "a" more than once.'
    ]);
    expect(configProblems({ gender: 'other', dietChecklist: [], gymProfiles: 'Gym', bodyweight: { unit: 'stone', entries: [{ date: '2026-02-30', weight: 70 }] } })).toEqual([
      'gender should be "male" or "female".', 'gymProfiles should be a list, in [ ].', 'dietChecklist should be an object, in { }.',
      'bodyweight.unit should be "lb" or "kg".', 'bodyweight.entries #1: date should be a date like 2026-01-31.'
    ]);
    expect(configProblems({ waterTracker: { glassMl: 0, barMax: 6.5 } })).toHaveLength(2);
    expect(configProblems([])).toEqual(['The config should be one JSON object, in { }.']);
  });
  it('imports nothing when anything is wrong, with one readable message', () => {
    const before = structuredClone(base);
    const bad = { targets: { calories: 1800 }, ...items(...Array.from({ length: 10 }, (_, i) => ({ id: `i${i}`, label: 'X', kcal: 1 }))) };
    let err: unknown;
    try { applyConfig(base, bad); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(ConfigError);
    expect((err as ConfigError).problems).toHaveLength(10);
    expect((err as Error).message).toMatch(/^Nothing was imported\. Fix these 10 problems and try again:\n• dietChecklist\.items "i0": proteinG is missing\.[\s\S]*…and 2 more\.$/);
    expect(base).toEqual(before);
  });
  it('never writes to the console', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => vi.spyOn(console, m).mockImplementation(() => {}));
    applyConfig(base, sample);
    expect(() => applyConfig(base, { targets: 5 })).toThrow();
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});
