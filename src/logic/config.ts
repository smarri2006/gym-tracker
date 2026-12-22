import type { BodyweightEntry, DietItem, ProfileRule, Settings, Supplement } from '../types';
import { isISODate } from './dates';
import { cleanNumber } from './validate';
import { DEFAULT_WATER, parseWater } from './water';

export function defaultSettings(ranges: Record<string, [number, number]>, optional: string[]): Settings {
  return {
    targets: { calories: null, proteinG: null, waterGoalMl: null },
    safetyCues: { enabled: false, repCap: 12, flagRirZero: true, breathingReminder: true, suggestWeightBumpWhenAllSetsHitCap: true },
    gymProfiles: ['Default'],
    activeProfile: 'Default',
    importRules: { profileByDate: [], skipUndatedRows: true },
    diet: { items: [], freeEntryMeals: ['lunch', 'dinner'], supplements: [] },
    bodyweightUnit: 'lb',
    weightUnit: 'lb',
    distanceUnit: 'km',
    weeklyGainThreshold: null,
    restSeconds: 120,
    defaultSets: 3,
    backgroundAlarm: true,
    keepAwake: true,
    gender: 'male',
    exercisePrefs: {},
    ranges: structuredClone(ranges),
    optionalRegions: [...optional],
    showWater: false,
    water: structuredClone(DEFAULT_WATER),
    trackDiet: true,
    configImported: false
  };
}

const obj = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

export interface ConfigResult { settings: Settings; bodyweight: BodyweightEntry[]; warnings: string[] }

/** Top-level config keys applyConfig reads. Anything else is reported, so a typo is not silently dropped; keys starting with "_" are notes. */
export const CONFIG_KEYS = ['gender', 'trackDiet', 'targets', 'safetyCues', 'gymProfiles', 'importRules', 'waterTracker', 'dietChecklist', 'bodyweight'];

/** Reads a gender answer ("female", "Woman", "F", ...); undefined when it is neither. */
export function parseGender(v: unknown): Settings['gender'] | undefined {
  const g = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (['female', 'woman', 'f'].includes(g)) return 'female';
  if (['male', 'man', 'm'].includes(g)) return 'male';
  return undefined;
}

/** Apply an imported my-config.json onto current settings. Unknown or invalid fields are ignored with a warning. */
export function applyConfig(current: Settings, raw: unknown): ConfigResult {
  const c = obj(raw);
  if (!c) throw new Error('Config must be a JSON object.');
  const s: Settings = structuredClone(current);
  const warnings: string[] = [];
  for (const k of Object.keys(c)) if (!CONFIG_KEYS.includes(k) && !k.startsWith('_')) warnings.push(`Ignored unknown field "${k}".`);

  if (c.gender !== undefined) {
    const g = parseGender(c.gender);
    if (g) s.gender = g; else warnings.push('Ignored "gender": use "male" or "female".');
  }

  if (c.trackDiet !== undefined) {
    if (typeof c.trackDiet === 'boolean') s.trackDiet = c.trackDiet;
    else warnings.push('Ignored "trackDiet": use true or false.');
  }

  const t = obj(c.targets);
  if (t) {
    s.targets = {
      calories: cleanNumber(t.calories, 'kcal'),
      proteinG: cleanNumber(t.proteinG, 'protein'),
      waterGoalMl: cleanNumber(t.waterGoalMl, 'count')
    };
    if (s.targets.waterGoalMl) s.showWater = true;
  }

  const wt = obj(c.waterTracker);
  if (wt) {
    const r = parseWater(wt, s.water);
    s.water = r.water;
    s.showWater = true;
    // the same goal as targets.waterGoalMl, which wins when the file has both
    if (r.dailyGoalMl !== null && !(t && s.targets.waterGoalMl)) s.targets.waterGoalMl = r.dailyGoalMl;
    warnings.push(...r.warnings);
  }

  const sc = obj(c.safetyCues);
  if (sc) {
    const cap = cleanNumber(sc.repCap, 'reps');
    s.safetyCues = {
      enabled: bool(sc.enabled, s.safetyCues.enabled),
      repCap: cap ?? s.safetyCues.repCap,
      flagRirZero: bool(sc.flagRirZero, s.safetyCues.flagRirZero),
      breathingReminder: bool(sc.breathingReminder, s.safetyCues.breathingReminder),
      suggestWeightBumpWhenAllSetsHitCap: bool(sc.suggestWeightBumpWhenAllSetsHitCap, s.safetyCues.suggestWeightBumpWhenAllSetsHitCap)
    };
  }

  if (Array.isArray(c.gymProfiles)) {
    const p = c.gymProfiles.map(str).filter((x): x is string => !!x);
    if (p.length) { s.gymProfiles = [...new Set(p)]; if (!s.gymProfiles.includes(s.activeProfile)) s.activeProfile = s.gymProfiles[0]; }
  }

  const ir = obj(c.importRules);
  if (ir) {
    const rules: ProfileRule[] = [];
    for (const r of Array.isArray(ir.profileByDate) ? ir.profileByDate : []) {
      const o = obj(r); const profile = str(o?.profile);
      if (!o || !profile) { warnings.push('Skipped an import rule without a profile.'); continue; }
      const rule: ProfileRule = { profile };
      if (o.from !== undefined) { if (isISODate(o.from)) rule.from = o.from; else warnings.push(`Bad "from" date in import rule for ${profile}.`); }
      if (o.until !== undefined) { if (isISODate(o.until)) rule.until = o.until; else warnings.push(`Bad "until" date in import rule for ${profile}.`); }
      rules.push(rule);
    }
    s.importRules = { profileByDate: rules, skipUndatedRows: bool(ir.skipUndatedRows, true) };
  }

  const dc = obj(c.dietChecklist);
  if (dc) {
    const items: DietItem[] = [];
    for (const it of Array.isArray(dc.items) ? dc.items : []) {
      const o = obj(it); const id = str(o?.id); const label = str(o?.label);
      if (!o || !id || !label) { warnings.push('Skipped a diet item without id/label.'); continue; }
      const item: DietItem = {
        id, label, meal: str(o.meal) ?? 'other',
        kcal: cleanNumber(o.kcal, 'kcal') ?? 0, proteinG: cleanNumber(o.proteinG, 'protein') ?? 0
      };
      const m = obj(o.maxPerSitting);
      const amt = m ? cleanNumber(m.amount, 'count') : null;
      if (m && amt !== null) item.maxPerSitting = { amount: amt, unit: str(m.unit) ?? '' };
      if (o.flexible === true) item.flexible = true;
      items.push(item);
    }
    const supps: Supplement[] = [];
    for (const sp of Array.isArray(dc.supplements) ? dc.supplements : []) {
      const o = obj(sp); const id = str(o?.id); const label = str(o?.label);
      if (o && id && label) supps.push({ id, label, optional: o.optional === true });
    }
    const free = Array.isArray(dc.freeEntryMeals) ? dc.freeEntryMeals.map(str).filter((x): x is string => !!x) : s.diet.freeEntryMeals;
    s.diet = { items, supplements: supps, freeEntryMeals: free };
  }

  const bw: BodyweightEntry[] = [];
  const b = obj(c.bodyweight);
  if (b) {
    if (b.unit === 'lb' || b.unit === 'kg') { s.bodyweightUnit = b.unit; s.weightUnit = b.unit; }
    const thr = cleanNumber(b.weeklyGainThreshold, 'count');
    if (thr !== null) s.weeklyGainThreshold = thr;
    for (const e of Array.isArray(b.entries) ? b.entries : []) {
      const o = obj(e); const w = cleanNumber(o?.weight, 'bodyweight');
      if (o && isISODate(o.date) && w !== null) bw.push({ date: o.date, weight: w });
    }
  }

  s.configImported = true;
  return { settings: s, bodyweight: bw, warnings };
}

export function profileForDate(date: string, rules: ProfileRule[]): string | undefined {
  for (const r of rules) {
    if (r.from && date < r.from) continue;
    if (r.until && date > r.until) continue;
    return r.profile;
  }
  return undefined;
}
