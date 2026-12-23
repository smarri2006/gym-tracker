import type { CounterItem, DietDay, DietItem, Macros, Settings } from '../types';
import { addDays } from './dates';

export function emptyDietDay(date: string): DietDay {
  return { date, checked: {}, counts: {}, free: {}, supplements: {}, sittings: {}, waterMl: 0 };
}

const NONE: Macros = { kcal: 0, proteinG: 0 };
const add = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, proteinG: a.proteinG + b.proteinG });
const times = (m: Macros, n: number): Macros => ({ kcal: m.kcal * n, proteinG: m.proteinG * n });
const sum = (list: Macros[]) => list.reduce(add, NONE);

/** How many of a counter item were eaten. A day ticked while the item was still a checkbox counts as the suggested amount. */
export function countOf(day: DietDay, item: CounterItem): number {
  return day.counts?.[item.id] ?? (day.checked[item.id] ? item.suggestedDaily ?? 1 : 0);
}
/** Tap + (dir 1) or − (dir −1). Never below zero, and no upper limit. */
export function stepCount(count: number, dir: 1 | -1, item: CounterItem): number {
  return Math.max(0, count + dir * item.step);
}

/** What an item added on a day. */
export function eaten(day: DietDay, item: DietItem): Macros {
  if (item.type === 'counter') return times(item.perUnit, countOf(day, item));
  return day.checked[item.id] ? { kcal: item.kcal, proteinG: item.proteinG } : NONE;
}
/** What an item adds when followed as planned: ticked, or counted up to its suggested amount. */
export function planned(item: DietItem): Macros {
  return item.type === 'counter' ? times(item.perUnit, item.suggestedDaily ?? 0) : { kcal: item.kcal, proteinG: item.proteinG };
}
/** Is an item finished for the day? A counter is once it reaches its suggested amount (or one, without a suggestion). */
export function isDone(day: DietDay, item: DietItem): boolean {
  return item.type === 'counter' ? countOf(day, item) >= Math.max(1, item.suggestedDaily ?? 1) : !!day.checked[item.id];
}

export interface DietTotals { required: Macros; optional: Macros; free: Macros; combined: Macros }

/** The day's totals so far. Kept as floats: round only to display. */
export function dietTotals(day: DietDay, items: DietItem[]): DietTotals {
  const required = sum(items.filter(i => !i.optional).map(i => eaten(day, i)));
  const optional = sum(items.filter(i => i.optional).map(i => eaten(day, i)));
  const free = sum(Object.values(day.free).map(f => ({ kcal: f.kcal ?? 0, proteinG: f.proteinG ?? 0 })));
  return { required, optional, free, combined: add(add(required, optional), free) };
}

/** Where the day ends up: with everything required done, and with the suggested optional items too. Free entries count in both. */
export function dietPlan(day: DietDay, items: DietItem[]): { required: Macros; withOptional: Macros } {
  const most = (i: DietItem): Macros => { const a = eaten(day, i), b = planned(i); return { kcal: Math.max(a.kcal, b.kcal), proteinG: Math.max(a.proteinG, b.proteinG) }; };
  const required = add(dietTotals(day, items).free, sum(items.filter(i => !i.optional).map(most)));
  return { required, withOptional: add(required, sum(items.filter(i => i.optional).map(most))) };
}

/** Target minus what was eaten: negative when over, null without a target. */
export function remaining(total: Macros, targets: Pick<Settings['targets'], 'calories' | 'proteinG'>): { kcal: number | null; proteinG: number | null } {
  return {
    kcal: targets.calories == null ? null : targets.calories - total.kcal,
    proteinG: targets.proteinG == null ? null : targets.proteinG - total.proteinG
  };
}

/** Was any food logged that day? */
export function hasFood(day: DietDay): boolean {
  return Object.values(day.checked).some(Boolean) || Object.values(day.counts ?? {}).some(n => n > 0) || Object.values(day.free).some(f => !!f.kcal || !!f.proteinG);
}

const IRREGULAR: Record<string, string> = { half: 'halves', loaf: 'loaves' };
/** "1 cracker", "2 crackers". Measures like g or tbsp stay as they are. */
export function unitLabel(unit: string, n: number): string {
  if (n === 1 || /^(g|kg|mg|ml|cl|l|oz|lb|tsp|tbsp)$/i.test(unit)) return unit;
  if (IRREGULAR[unit]) return IRREGULAR[unit];
  if (/s$/.test(unit) && !/ss$/.test(unit)) return unit; // already plural
  if (/(ss|x|ch|sh)$/.test(unit)) return `${unit}es`;
  return /[^aeiou]y$/.test(unit) ? `${unit.slice(0, -1)}ies` : `${unit}s`;
}

export function overSittings(day: DietDay, items: DietItem[]): { label: string; unit: string; max: number; amount: number }[] {
  const out: ReturnType<typeof overSittings> = [];
  for (const it of items) {
    if (it.type === 'counter' || !it.maxPerSitting) continue;
    for (const a of day.sittings[it.id] ?? []) if (a > it.maxPerSitting.amount) out.push({ label: it.label, unit: it.maxPerSitting.unit, max: it.maxPerSitting.amount, amount: a });
  }
  return out;
}

/** A day counts toward the streak when both calories and protein are within 5% of target (or above). */
export function dayHitsTargets(day: DietDay | undefined, settings: Pick<Settings, 'targets' | 'diet'>): boolean {
  if (!day) return false;
  const { calories, proteinG } = settings.targets;
  if (calories == null && proteinG == null) return false;
  const t = dietTotals(day, settings.diet.items).combined;
  // compare what the screen shows, so float dust never misses a target
  return (calories == null || Math.round(t.kcal) >= calories * 0.95) && (proteinG == null || Math.round(t.proteinG * 10) / 10 >= proteinG * 0.95);
}

/** Consecutive qualifying days ending today (today is allowed to be in progress). */
export function streak(days: Map<string, DietDay>, settings: Pick<Settings, 'targets' | 'diet'>, todayIso: string): number {
  let d = dayHitsTargets(days.get(todayIso), settings) ? todayIso : addDays(todayIso, -1);
  let n = 0;
  while (dayHitsTargets(days.get(d), settings)) { n++; d = addDays(d, -1); }
  return n;
}

export const MEAL_LABELS: Record<string, string> = {
  morning: 'Morning', breakfast: 'Breakfast', snack: 'Snacks', lunch: 'Lunch', dinner: 'Dinner',
  lunch_dinner: 'Lunch / Dinner', night: 'Night'
};
export function mealLabel(m: string): string {
  return MEAL_LABELS[m] ?? m.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/** Which item to suggest trimming: explicitly flexible first, else the largest snack, else the largest item. */
export function mostFlexibleItem(items: DietItem[]): DietItem | undefined {
  const bySize = [...items].sort((a, b) => planned(b).kcal - planned(a).kcal);
  return bySize.find(i => i.flexible) ?? bySize.find(i => i.meal === 'snack') ?? bySize[0];
}
