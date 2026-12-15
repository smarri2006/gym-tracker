import type { DayTemplate, Exercise, Seed } from '../types';

/**
 * Merge the bundled seed into stored data by id. New seed entries are added.
 * Existing entries are refreshed from the seed unless the user edited them;
 * user flags (favorite) are always kept. Custom exercises are never touched.
 */
export function mergeExercises(seed: Seed, stored: Exercise[]): Exercise[] {
  const byId = new Map(stored.map(e => [e.id, e]));
  const out: Exercise[] = [];
  for (const se of seed.exercises) {
    const cur = byId.get(se.id);
    if (!cur) out.push({ ...se });
    else if (cur.userEdited || cur.custom) out.push(cur);
    else out.push({ ...se, favorite: cur.favorite });
    byId.delete(se.id);
  }
  for (const rest of byId.values()) out.push(rest);
  return out;
}

/** Default day names that changed in a later seed. Stored copies of the old default follow along. */
const RENAMED_DAYS: Record<string, string> = { legs: 'Legs' };

/** Templates: add any day type the user does not have yet; keep existing (possibly edited) ones. */
export function mergeTemplates(seed: Seed, stored: DayTemplate[]): DayTemplate[] {
  const byId = new Map(stored.map(t => [t.id, t]));
  for (const [id, t] of Object.entries(seed.dayTypes)) {
    const cur = byId.get(id);
    if (!cur) byId.set(id, { id, name: t.name, main: [...t.main], extras: [...t.extras] });
    else if (cur.name === RENAMED_DAYS[id]) byId.set(id, { ...cur, name: t.name });
  }
  return [...byId.values()];
}

export function seedTemplate(seed: Seed, id: string): DayTemplate | undefined {
  const t = seed.dayTypes[id];
  return t && { id, name: t.name, main: [...t.main], extras: [...t.extras] };
}
