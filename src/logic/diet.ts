import type { DietDay, DietItem, Settings } from '../types';
import { addDays } from './dates';

export function emptyDietDay(date: string): DietDay {
  return { date, checked: {}, free: {}, supplements: {}, sittings: {}, waterMl: 0 };
}

export function dietTotals(day: DietDay, items: DietItem[]): { kcal: number; proteinG: number } {
  let kcal = 0, proteinG = 0;
  for (const it of items) if (day.checked[it.id]) { kcal += it.kcal; proteinG += it.proteinG; }
  for (const f of Object.values(day.free)) { kcal += f.kcal ?? 0; proteinG += f.proteinG ?? 0; }
  return { kcal: Math.round(kcal), proteinG: Math.round(proteinG * 10) / 10 };
}

export function overSittings(day: DietDay, items: DietItem[]): { item: DietItem; amount: number }[] {
  const out: { item: DietItem; amount: number }[] = [];
  for (const it of items) {
    if (!it.maxPerSitting) continue;
    for (const a of day.sittings[it.id] ?? []) if (a > it.maxPerSitting.amount) out.push({ item: it, amount: a });
  }
  return out;
}

/** A day counts toward the streak when both calories and protein are within 5% of target (or above). */
export function dayHitsTargets(day: DietDay | undefined, settings: Pick<Settings, 'targets' | 'diet'>): boolean {
  if (!day) return false;
  const { calories, proteinG } = settings.targets;
  if (calories == null && proteinG == null) return false;
  const t = dietTotals(day, settings.diet.items);
  return (calories == null || t.kcal >= calories * 0.95) && (proteinG == null || t.proteinG >= proteinG * 0.95);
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
  const flex = items.filter(i => i.flexible).sort((a, b) => b.kcal - a.kcal)[0];
  if (flex) return flex;
  const snacks = items.filter(i => i.meal === 'snack').sort((a, b) => b.kcal - a.kcal);
  return snacks[0] ?? [...items].sort((a, b) => b.kcal - a.kcal)[0];
}
