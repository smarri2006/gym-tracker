import { describe, expect, it } from 'vitest';
import { addedMeals, countOf, dietTotals, eaten, emptyDietDay, hasFood, isDone, mostFlexibleItem, newMealKey, overSittings, planned, stepCount, streak, unitLabel } from '../src/logic/diet';
import { applyConfig, defaultSettings } from '../src/logic/config';
import { fmtNum } from '../src/logic/validate';
import sample from '../my-config.example.json';
import type { CounterItem, DietDay, DietItem } from '../src/types';
import { seed } from './fixtures';

const base = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);
const { targets, diet: { items } } = applyConfig(base, sample).settings;
const crackers = items.find(i => i.id === 'crackers') as CounterItem;

/** Everything required ticked, and the optional counters at their suggested amounts. */
const fullDay = (date = '2026-01-01'): DietDay => ({
  ...emptyDietDay(date),
  checked: Object.fromEntries(items.filter(i => i.type !== 'counter').map(i => [i.id, true])),
  counts: Object.fromEntries(items.filter((i): i is CounterItem => i.type === 'counter').map(i => [i.id, i.suggestedDaily!]))
});

describe('diet totals', () => {
  it('splits required, optional and combined', () => {
    const t = dietTotals(fullDay(), items);
    expect(t.required.kcal).toBeCloseTo(1838, 6);
    expect(t.required.proteinG).toBeCloseTo(121.1, 6);
    expect(t.optional.kcal).toBeCloseTo(369, 6);
    expect(t.optional.proteinG).toBeCloseTo(10.4, 6);
    expect(t.combined.kcal).toBeCloseTo(2207, 6);
    expect(t.combined.proteinG).toBeCloseTo(131.5, 6);
  });
  it('counts assumed items as required once ticked', () => {
    const day = { ...emptyDietDay('2026-01-01'), checked: { lunch_guess: true } };
    expect(items.find(i => i.id === 'lunch_guess')?.assumed).toBe(true);
    expect(dietTotals(day, items).required).toEqual({ kcal: 200, proteinG: 4 });
  });
  it('adds meals typed in by hand to the combined total only', () => {
    const day = { ...fullDay(), free: { meal_1: { text: 'x', kcal: 250, proteinG: 15 }, meal_2: { text: '', kcal: 100, proteinG: null } } };
    const t = dietTotals(day, items);
    expect(t.free).toEqual({ kcal: 350, proteinG: 15 });
    expect(t.required.kcal).toBeCloseTo(1838, 6);
    expect(t.combined.kcal).toBeCloseTo(2557, 6);
  });
  it('keeps floats until display', () => {
    const day = { ...emptyDietDay('2026-01-01'), counts: { crackers: 3 } };
    expect(eaten(day, crackers).kcal).toBe(46.5);
    expect(fmtNum(eaten(day, { ...crackers, perUnit: { kcal: 9.99, proteinG: 0.13 } }).kcal, 0)).toBe('30');
  });
});

describe('counters', () => {
  it('step by the item step, stop at zero and have no upper limit', () => {
    expect(stepCount(0, 1, crackers)).toBe(1);
    expect(stepCount(1, -1, crackers)).toBe(0);
    expect(stepCount(0, -1, crackers)).toBe(0);
    expect(stepCount(3, -1, { ...crackers, step: 5 })).toBe(0);
    let n = 0; for (let i = 0; i < 500; i++) n = stepCount(n, 1, crackers);
    expect(n).toBe(500);
  });
  it('ignore limits in the config', () => {
    const r = applyConfig(base, { dietChecklist: { items: [{ id: 'a', type: 'counter', label: 'A', perUnit: { kcal: 1, proteinG: 0 }, max: 3, sittingLimit: { amount: 2, unit: 'g' } }] } });
    expect(r.settings.diet.items).toEqual([{ id: 'a', type: 'counter', label: 'A', meal: 'other', unit: 'piece', step: 1, perUnit: { kcal: 1, proteinG: 0 }, suggestedDaily: null }]);
    expect(overSittings({ ...emptyDietDay('2026-01-01'), counts: { a: 99 }, sittings: { a: [99] } }, r.settings.diet.items)).toEqual([]);
  });
  it('keep days logged while the item was still a checkbox', () => {
    const { counts: _, ...old } = { ...emptyDietDay('2026-01-01'), checked: { crackers: true } };
    expect(countOf(old, crackers)).toBe(10);
    expect(dietTotals(old, items).optional.kcal).toBeCloseTo(155, 6);
    expect(countOf({ ...old, counts: { crackers: 0 } }, crackers)).toBe(0);
    expect(countOf(old, { ...crackers, suggestedDaily: null })).toBe(1);
  });
  it('are done at the suggested amount', () => {
    const at = (n: number) => isDone({ ...emptyDietDay('2026-01-01'), counts: { crackers: n } }, crackers);
    expect([at(0), at(9), at(10), at(11)]).toEqual([false, false, true, true]);
  });
  it('name their units', () => {
    expect(['cracker', 'half', 'strawberry', 'slice', 'peach', 'g'].map(u => unitLabel(u, 2))).toEqual(['crackers', 'halves', 'strawberries', 'slices', 'peaches', 'g']);
    expect(unitLabel('half', 1)).toBe('half');
    expect(unitLabel('half', 0)).toBe('halves');
  });
});

describe('diet days', () => {
  it('reads items saved before types existed as checkboxes', () => {
    const old: DietItem[] = [{ id: 'x', meal: 'snack', label: 'X', kcal: 90, proteinG: 3 }];
    expect(dietTotals({ ...emptyDietDay('2026-01-01'), checked: { x: true } }, old).required).toEqual({ kcal: 90, proteinG: 3 });
  });
  it('lists added meals in order, with lunch and dinner entries from older days', () => {
    const day = { ...emptyDietDay('2026-01-01'), free: {
      lunch: { text: 'Wrap', kcal: 400, proteinG: 20 }, dinner: { text: ' ', kcal: 300, proteinG: null },
      snack: { text: '', kcal: null, proteinG: null }, meal_1: { text: '', kcal: 0, proteinG: 5 }
    } };
    expect(addedMeals(day).map(m => [m.key, m.name])).toEqual([['lunch', 'Wrap'], ['dinner', 'Dinner'], ['meal_1', 'Meal 1']]);
    expect(newMealKey(day)).toBe('meal_2');
    expect(newMealKey(emptyDietDay('2026-01-01'))).toBe('meal_1');
  });
  it('knows whether food was logged', () => {
    expect(hasFood(emptyDietDay('2026-01-01'))).toBe(false);
    expect(hasFood({ ...emptyDietDay('2026-01-01'), waterMl: 600 })).toBe(false);
    expect(hasFood({ ...emptyDietDay('2026-01-01'), counts: { crackers: 1 } })).toBe(true);
  });
  it('warns on sittings over the cap of a checkbox item', () => {
    const day = { ...emptyDietDay('2026-01-01'), sittings: { cheese: [30, 55] } };
    expect(overSittings(day, items)).toEqual([{ label: 'Sample cheese', unit: 'g', max: 40, amount: 55 }]);
  });
  it('counts a streak of days that reach both targets', () => {
    const settings = { targets, diet: { items, supplements: [] } };
    const days = new Map(['2026-01-08', '2026-01-09'].map(d => [d, fullDay(d)]));
    expect(streak(days, settings, '2026-01-10')).toBe(2);
    expect(streak(days, settings, '2026-01-12')).toBe(0);
  });
  it('suggests trimming a flexible item, else the biggest snack', () => {
    expect(mostFlexibleItem(items)?.id).toBe('dried_fruit');
    expect(planned(mostFlexibleItem(items)!).kcal).toBeCloseTo(214, 6);
    expect(mostFlexibleItem([...items, { id: 'f', meal: 'night', label: 'F', kcal: 1, proteinG: 0, flexible: true }])?.id).toBe('f');
  });
});
