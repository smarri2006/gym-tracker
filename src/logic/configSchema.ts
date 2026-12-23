/**
 * The shape an imported config must have. A config is checked in full before anything is saved, so a
 * broken file changes nothing and the person sees every problem at once. Missing optional fields are
 * fine (applyConfig fills in defaults); a field that is there but unusable is an error. Pure.
 */
import { isISODate } from './dates';
import { cleanNumber, fieldRange, type FieldKind } from './validate';

type Obj = Record<string, unknown>;
/** Checks one value. `name` is how the message refers to it. */
type Rule = (v: unknown, name: string, problems: string[]) => void;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const missing = (v: unknown) => v === undefined || v === null;
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();

const string: Rule = (v, name, out) => { if (!text(v)) out.push(`${name} should be text.`); };
const bool: Rule = (v, name, out) => { if (typeof v !== 'boolean') out.push(`${name} should be true or false.`); };
const date: Rule = (v, name, out) => { if (!isISODate(v)) out.push(`${name} should be a date like 2026-01-31.`); };
const num = (kind: FieldKind, opts: { whole?: boolean; positive?: boolean } = {}): Rule => (v, name, out) => {
  const n = cleanNumber(v, kind), r = fieldRange(kind), whole = opts.whole || r.int;
  if (n !== null && (!whole || Number.isInteger(n)) && !(opts.positive && n <= 0)) return;
  out.push(`${name} should be a ${whole ? 'whole ' : ''}number ${opts.positive && r.min === 0 ? 'above 0, up to' : `from ${r.min} to`} ${r.max}.`);
};
const oneOf = (...allowed: string[]): Rule => (v, name, out) => {
  if (typeof v !== 'string' || !allowed.includes(v)) out.push(`${name} should be ${allowed.map(a => `"${a}"`).join(' or ')}.`);
};

/** "targets" + "calories" is targets.calories; a list entry reads better as: items "eggs": kcal. */
const child = (name: string, key: string) => (!name ? key : /["\d]$/.test(name) ? `${name}: ${key}` : `${name}.${key}`);

const shape = (fields: Record<string, Rule>, required: string[] = []): Rule => (v, name, out) => {
  if (!isObj(v)) { out.push(`${name} should be an object, in { }.`); return; }
  for (const [key, rule] of Object.entries(fields)) {
    if (!missing(v[key])) rule(v[key], child(name, key), out);
    else if (required.includes(key)) out.push(`${child(name, key)} is missing.`);
  }
};
const list = (rule: Rule, opts: { uniqueIds?: boolean } = {}): Rule => (v, name, out) => {
  if (!Array.isArray(v)) { out.push(`${name} should be a list, in [ ].`); return; }
  const seen = new Set<string>();
  v.forEach((x, i) => {
    const id = isObj(x) && text(x.id) ? x.id.trim() : null;
    rule(x, id ? `${name} "${id}"` : `${name} #${i + 1}`, out);
    if (!opts.uniqueIds || !id) return;
    if (seen.has(id)) out.push(`${name} has the id "${id}" more than once.`);
    seen.add(id);
  });
};

const ITEM_BASE = { id: string, label: string, meal: string, optional: bool, assumed: bool };
const checkItem = shape({
  ...ITEM_BASE, kcal: num('kcal'), proteinG: num('protein'), flexible: bool,
  maxPerSitting: shape({ amount: num('count'), unit: string }, ['amount'])
}, ['id', 'label', 'kcal', 'proteinG']);
const counterItem = shape({
  ...ITEM_BASE, unit: string, step: num('count', { whole: true, positive: true }), suggestedDaily: num('count', { whole: true }), flexible: bool,
  perUnit: shape({ kcal: num('kcal'), proteinG: num('protein') }, ['kcal', 'proteinG'])
}, ['id', 'label', 'perUnit']);
const dietItem: Rule = (v, name, out) => {
  const type = isObj(v) && !missing(v.type) ? v.type : 'check';
  oneOf('check', 'counter')(type, child(name, 'type'), out);
  (type === 'counter' ? counterItem : checkItem)(v, name, out);
};

const gender: Rule = (v, name, out) => {
  if (!/^\s*(female|woman|f|male|man|m)\s*$/i.test(typeof v === 'string' ? v : '')) out.push(`${name} should be "male" or "female".`);
};

const CONFIG = shape({
  gender,
  trackDiet: bool,
  targets: shape({ calories: num('kcal'), proteinG: num('protein'), waterGoalMl: num('count') }),
  waterTracker: shape({
    glassMl: num('glassMl'), glassOz: num('count', { positive: true }), barMax: num('glasses', { whole: true }), step: num('glasses'),
    goalGlasses: shape({ rest: num('glasses'), default: num('glasses'), training: num('glasses') }), dailyGoalMl: num('count', { positive: true })
  }),
  safetyCues: shape({ enabled: bool, repCap: num('reps'), flagRirZero: bool, breathingReminder: bool, suggestWeightBumpWhenAllSetsHitCap: bool }),
  gymProfiles: list(string),
  importRules: shape({ profileByDate: list(shape({ profile: string, from: date, until: date }, ['profile'])), skipUndatedRows: bool }),
  dietChecklist: shape({
    items: list(dietItem, { uniqueIds: true }),
    freeEntryMeals: list(string),
    supplements: list(shape({ id: string, label: string, optional: bool }, ['id', 'label']), { uniqueIds: true })
  }),
  bodyweight: shape({
    unit: oneOf('lb', 'kg'), weeklyGainThreshold: num('count'),
    entries: list(shape({ date, weight: num('bodyweight') }, ['date', 'weight']))
  })
});

/** Top-level fields the app reads. */
export const CONFIG_KEYS = ['gender', 'trackDiet', 'targets', 'safetyCues', 'gymProfiles', 'importRules', 'waterTracker', 'dietChecklist', 'bodyweight'];

/** Every problem in a config, in plain words. Empty when it can be imported. */
export function configProblems(raw: unknown): string[] {
  if (!isObj(raw)) return ['The config should be one JSON object, in { }.'];
  const problems: string[] = [];
  CONFIG(raw, '', problems);
  return problems;
}

const SHOWN = 8;
/** Thrown when a config cannot be imported. The message names the fields, for the person (or their AI) to fix. */
export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    const more = problems.length - SHOWN;
    super(`Nothing was imported. Fix ${problems.length === 1 ? 'this' : `these ${problems.length} problems`} and try again:\n`
      + problems.slice(0, SHOWN).map(p => `• ${p}`).join('\n') + (more > 0 ? `\n…and ${more} more.` : ''));
    this.name = 'ConfigError';
  }
}
