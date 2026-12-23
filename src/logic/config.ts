import type { BodyweightEntry, DietItem, ProfileRule, Settings, Supplement } from '../types';
import { isISODate } from './dates';
import { CONFIG_KEYS, ConfigError, configProblems } from './configSchema';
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

/** Reads a gender answer ("female", "Woman", "F", ...); undefined when it is neither. */
export function parseGender(v: unknown): Settings['gender'] | undefined {
  const g = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (['female', 'woman', 'f'].includes(g)) return 'female';
  if (['male', 'man', 'm'].includes(g)) return 'male';
  return undefined;
}

/**
 * Apply an imported my-config.json onto current settings. Throws a ConfigError listing every problem
 * when the config does not fit the schema, so nothing is half-imported. Missing fields get defaults.
 * Unknown top-level fields only warn, so a typo is not silently dropped; keys starting with "_" are notes.
 */
export function applyConfig(current: Settings, raw: unknown): ConfigResult {
  const problems = configProblems(raw);
  if (problems.length) throw new ConfigError(problems);
  const c = obj(raw)!;
  const s: Settings = structuredClone(current);
  const warnings: string[] = [];
  for (const k of Object.keys(c)) if (!CONFIG_KEYS.includes(k) && !k.startsWith('_')) warnings.push(`Ignored unknown field "${k}".`);

  s.gender = parseGender(c.gender) ?? s.gender;
  s.trackDiet = bool(c.trackDiet, s.trackDiet);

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
      if (!o || !profile) continue;
      const rule: ProfileRule = { profile };
      if (isISODate(o.from)) rule.from = o.from;
      if (isISODate(o.until)) rule.until = o.until;
      rules.push(rule);
    }
    s.importRules = { profileByDate: rules, skipUndatedRows: bool(ir.skipUndatedRows, true) };
  }

  const dc = obj(c.dietChecklist);
  if (dc) {
    const items = (Array.isArray(dc.items) ? dc.items : []).map(it => parseDietItem(obj(it)!));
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

/** One checklist item that already passed the schema, with defaults filled in. */
function parseDietItem(o: Record<string, unknown>): DietItem {
  const base = {
    id: str(o.id)!, label: str(o.label)!, meal: str(o.meal) ?? 'other',
    ...(o.optional === true && { optional: true }), ...(o.assumed === true && { assumed: true }), ...(o.flexible === true && { flexible: true })
  };
  const macros = (m: Record<string, unknown>) => ({ kcal: cleanNumber(m.kcal, 'kcal') ?? 0, proteinG: cleanNumber(m.proteinG, 'protein') ?? 0 });
  if (o.type === 'counter') {
    return {
      ...base, type: 'counter', unit: str(o.unit) ?? 'piece', step: cleanNumber(o.step, 'count') ?? 1,
      perUnit: macros(obj(o.perUnit)!), suggestedDaily: cleanNumber(o.suggestedDaily, 'count')
    };
  }
  const m = obj(o.maxPerSitting), amount = m ? cleanNumber(m.amount, 'count') : null;
  return { ...base, type: 'check', ...macros(o), ...(m && amount !== null && { maxPerSitting: { amount, unit: str(m.unit) ?? '' } }) };
}

export function profileForDate(date: string, rules: ProfileRule[]): string | undefined {
  for (const r of rules) {
    if (r.from && date < r.from) continue;
    if (r.until && date > r.until) continue;
    return r.profile;
  }
  return undefined;
}
