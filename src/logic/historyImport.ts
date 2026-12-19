/**
 * Past workouts from anywhere: a prompt that has any AI chat turn the user's old logs (spreadsheets,
 * notes, screenshots) into one standard JSON, and the planner that turns that JSON into sessions,
 * custom exercises, bodyweight entries and, if wanted, the split. Pure: no DOM, no storage.
 */
import type { BodyweightEntry, DayTemplate, Entry, Exercise, FaultReason, ProfileRule, Session, SetRow, Split, Tracking } from '../types';
import { isISODate } from './dates';
import { profileForDate } from './config';
import { cleanNumber } from './validate';
import { isFaultReason, uid } from './sets';
import { normName, resolveName } from './xlsxImport';
import { MAX_EXTRAS, MAX_MAIN, REST, newDayId } from './splits';

// ---------- the prompt ----------
export interface PromptContext {
  bank: Pick<Exercise, 'id' | 'name' | 'tracking' | 'sides' | 'oneOff'>[];
  regionIds: string[];
  unit: 'kg' | 'lb';
  distanceUnit: 'km' | 'mi';
  gyms: string[];
  split: { name: string; days: string[] };
}

/** Placeholder history in the import format. It is checked against the planner in the tests. */
export const EXAMPLE_HISTORY = {
  unit: 'kg',
  workouts: [
    {
      date: '2026-01-12', day: 'Push',
      exercises: [
        { id: 'barbell_bench_press', warmup: [40, 10], sets: [[60, 8, 2], [60, 8, 1], [60, 6, 0]] },
        { id: 'lateral_raise', sets: [[10, 12], { weight: 12.5, reps: 7, faulty: 'heavy' }] },
        { name: 'Landmine Press', muscles: { delt_front: 1, chest_upper: 0.5, triceps_lateral: 0.5 }, equipment: 'barbell', sets: [[25, 10], [25, 10]] }
      ]
    },
    {
      date: '2026-01-13', day: 'Pull',
      exercises: [
        { id: 'single_arm_dumbbell_row', side: 'one', sets: [[24, 10], { weight: 24, left: 10, right: 8 }] },
        { id: 'treadmill', cardio: { minutes: 20, distance: 3 } }
      ]
    }
  ],
  bodyweight: [{ date: '2026-01-12', weight: 80.5 }],
  split: {
    name: 'Push / Pull / Legs',
    days: [
      { name: 'Push', exercises: ['barbell_bench_press', 'lateral_raise', 'Landmine Press'] },
      { name: 'Pull', exercises: ['single_arm_dumbbell_row', 'lat_pulldown'] },
      { name: 'Legs', exercises: ['leg_press', 'seated_leg_curl'] }
    ],
    order: ['Push', 'Pull', 'Legs', 'rest']
  }
};

const note = (e: PromptContext['bank'][number]) => {
  const n = [
    e.tracking === 'duration_distance' ? 'cardio' : e.tracking === 'assisted_reps' ? 'assisted' : e.tracking === 'bodyweight_reps' ? 'bodyweight' : '',
    e.sides === 'single' ? 'always one side' : e.sides === 'either' ? 'can be one side' : ''
  ].filter(Boolean);
  return n.length ? ` (${n.join(', ')})` : '';
};

export function historyPrompt(ctx: PromptContext): string {
  const list = ctx.bank.filter(e => !e.oneOff).map(e => `${e.id}: ${e.name}${note(e)}`).join('\n');
  return `I'm moving my past workouts into a gym tracker app. Help me turn them into the app's import format.

1. Ask me to share my past workouts: spreadsheets, notes, screenshots, exported files, anything. Read all of it.
2. For each workout, work out the date, the exercises, and every set's weight and reps (and reps in reserve, RIR 0-3, if I noted effort). Also pick up any bodyweight log.
3. Match each exercise to the app's exercise list below and use its id. If one isn't on the list, give it a clear "name", the muscles it works (ids from the muscle list, 1 for main and 0.5 for secondary) and its equipment.
4. Clean it up as you go: fix typos and inconsistent names, decide whether an exercise was done one side at a time (one arm or one leg), and convert units if I mixed them. If a number looks like a mistake (a weight far off my usual, impossible reps), make a sensible call or ask me. Mark sets I noted as bad reps, too heavy or partials as faulty.
5. Work out my split: the days I rotate through (like Push, Pull, Legs), the exercises on each (up to ${MAX_MAIN}), and their order, rest days included. Ask me to confirm it. If I have no history, ask me to describe my split instead and only send the split.
6. Before writing the JSON, tell me briefly what you changed or assumed, and ask about anything you're unsure of.

Then reply with the data in one \`\`\`json code block, in this format (placeholder values):
\`\`\`json
${JSON.stringify(EXAMPLE_HISTORY, null, 1)}
\`\`\`

Rules:
- Weights in ${ctx.unit} (set "unit" to match), distances in ${ctx.distanceUnit}, dates as "YYYY-MM-DD".
- Each set is [weight, reps] or [weight, reps, rir]. Use an object when a set needs more: "left" and "right" for different reps per side, "faulty": "heavy", "form", "partial" or "other" for bad reps. Weight is null for bodyweight-only sets; for assisted exercises it is the assistance.
- "side": "one" when an exercise was done one side at a time (weight and reps are then per side). Leave it out otherwise.
- "warmup" is one [weight, reps] warmup set, if I logged one.
- "day" is the name of the split day the workout was. "split.days[].exercises" and "split.order" use exercise ids (or the "name" of a new exercise) and day names; "rest" is a rest day.
- "gym": only if I trained at more than one gym or equipment set. My gyms in the app: ${ctx.gyms.join(', ') || 'none yet'}.
- Cardio gets "cardio": {"minutes", "distance", "avgHr"} instead of "sets".
- Leave out anything you don't know. No comments in the JSON.
- If there are more than about 60 workouts, split them over several code blocks, each a complete JSON object; I'll paste them one at a time.

After the code block, tell me: "Copy the JSON, then in the app open Settings and tap Paste workouts."

My current split, ${ctx.split.name}: ${ctx.split.days.join(', ')}

Muscles: ${ctx.regionIds.join(', ')}

App exercises (id: name):
${list}`;
}

// ---------- the planner ----------
export interface PlanContext {
  bank: Exercise[];
  templates: DayTemplate[];
  split: Split;
  sessions: Session[];
  /** Logged bodyweight. A date that has an entry already is left as it is. */
  bodyweight: BodyweightEntry[];
  regionIds: Set<string>;
  unit: 'kg' | 'lb';
  gyms: string[];
  activeProfile: string;
  rules: ProfileRule[];
  today: string;
}

export interface HistoryPlan {
  sessions: Session[];
  exercises: Exercise[];
  templates: DayTemplate[];
  bodyweight: BodyweightEntry[];
  gyms: string[];
  /** The split found in the file, ready to use (null when it is the current split already). Its new day templates are in `splitTemplates`. */
  split: Split | null;
  splitTemplates: DayTemplate[];
  /** Where the rotation should pick up with the new split: just after the latest workout's day. */
  splitIndex: number;
  /** The file's split is the one the app already uses. */
  splitIsCurrent: boolean;
  warnings: string[];
  /** `duplicates`: exercises already logged on that date. `bodyweightLogged`: dates that have a bodyweight already. */
  stats: { workouts: number; entries: number; sets: number; duplicates: number; bodyweightLogged: number; from: string | null; to: string | null };
}

const LB_PER_KG = 2.20462;
const EQUIPMENT = new Set(['machine', 'cable', 'dumbbell', 'barbell', 'ez_bar', 'bodyweight', 'cardio']);
const TRACKING = new Set<Tracking>(['weight_reps', 'bodyweight_reps', 'assisted_reps', 'duration_distance']);
const obj = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown, max = 80) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const isRest = (s: string) => /^(rest|off)/.test(normName(s));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'exercise';

/**
 * Turn pasted history into what to save. Idempotent: an exercise already logged on a date is skipped,
 * so pasting the same data twice, or overlapping parts, adds nothing new.
 * With `useSplit`, the file's split days are matched first and returned as the new split.
 */
export function planHistory(raw: unknown, ctx: PlanContext, useSplit = true): HistoryPlan {
  const root = obj(raw);
  if (!root) throw new Error('The workout data must be a JSON object.');
  const warnings: string[] = [];
  const warn = (w: string) => { if (!warnings.includes(w)) warnings.push(w); };

  // units: convert into the app's unit
  const fileUnit = root.unit === 'kg' || root.unit === 'lb' ? root.unit : ctx.unit;
  const factor = fileUnit === ctx.unit ? 1 : fileUnit === 'kg' ? LB_PER_KG : 1 / LB_PER_KG;
  if (factor !== 1) warn(`Weights converted from ${fileUnit} to ${ctx.unit}.`);
  const conv = (n: number | null) => (n === null || factor === 1 ? n : Math.round(n * factor * 10) / 10);

  // exercises: bank ids first, then names, then new custom exercises
  const bank = [...ctx.bank];
  const byId = new Map(bank.map(e => [e.id, e]));
  const created: Exercise[] = [];
  const customByName = new Map<string, Exercise>();
  /** An exercise the app already has, by id or by name. */
  const lookup = (...names: (string | undefined)[]): Exercise | null => {
    for (const n of names) {
      if (!n) continue;
      if (byId.has(n)) return byId.get(n)!;
      const hit = resolveName(n, bank).id ?? customByName.get(normName(n))?.id;
      if (hit && byId.has(hit)) return byId.get(hit)!;
    }
    return null;
  };
  const resolveExercise = (o: Record<string, unknown>, cardio: boolean): Exercise | null => {
    const id = str(o.id), name = str(o.name);
    const found = lookup(id, name);
    if (found) return found;
    if (!name) { warn(`Skipped exercise "${id}": it is not in the app's list and has no name.`); return null; }
    const muscles: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj(o.muscles) ?? {})) {
      if (!ctx.regionIds.has(k)) { warn(`Ignored unknown muscle "${k}" on ${name}.`); continue; }
      const w = typeof v === 'number' ? v : Number(v);
      if (w > 0) muscles[k] = w >= 0.75 ? 1 : 0.5;
    }
    const tracking: Tracking = TRACKING.has(o.tracking as Tracking) ? (o.tracking as Tracking) : cardio ? 'duration_distance' : 'weight_reps';
    if (tracking !== 'duration_distance' && !Object.keys(muscles).length) warn(`${name} has no muscles, so it won't count on the muscle map. Edit it in the exercise bank.`);
    let newId = `custom_${slug(name)}`, k = 2;
    while (byId.has(newId)) newId = `custom_${slug(name)}_${k++}`;
    const equipment = str(o.equipment);
    const ex: Exercise = {
      id: newId, name, group: 'custom', equipment: equipment && EQUIPMENT.has(equipment) ? equipment : cardio ? 'cardio' : 'machine',
      tracking, strain: 'moderate', muscles: tracking === 'duration_distance' ? {} : muscles, tip: '', custom: true, userEdited: true,
      sides: o.side === 'one' ? 'either' : undefined
    };
    created.push(ex); bank.push(ex); byId.set(ex.id, ex); customByName.set(normName(name), ex);
    return ex;
  };

  // new exercises are defined in the workouts; register them first so the split can name them
  const list = Array.isArray(root.workouts) ? root.workouts : [];
  for (const w of list) for (const e of Array.isArray(obj(w)?.exercises) ? (obj(w)!.exercises as unknown[]) : []) {
    const eo = obj(e);
    if (eo && str(eo.name) && !lookup(str(eo.id), str(eo.name))) resolveExercise(eo, !!obj(eo.cardio));
  }

  // the file's split, so workouts can be filed under its days
  const templates = new Map(ctx.templates.map(t => [t.id, t]));
  const taken = new Set([...templates.keys()]);
  const dayByName = new Map<string, string>();
  const splitTemplates: DayTemplate[] = [];
  let split: Split | null = null, splitIsCurrent = false;
  const fileDays: string[] = [];
  const fs = obj(root.split);
  if (fs && useSplit) {
    for (const d of Array.isArray(fs.days) ? fs.days : []) {
      const o = obj(d), name = str(o?.name, 40);
      if (!o || !name || isRest(name) || dayByName.has(normName(name))) continue;
      const ids: string[] = [];
      for (const x of Array.isArray(o.exercises) ? o.exercises : []) {
        const ex = typeof x === 'string' ? lookup(x) : obj(x) ? resolveExercise(obj(x)!, false) : null;
        if (!ex) { warn(`Left "${typeof x === 'string' ? x : '?'}" out of ${name}: it is not an exercise in the app or in the workouts.`); continue; }
        if (!ex.oneOff && !ids.includes(ex.id)) ids.push(ex.id);
      }
      const main = ids.slice(0, MAX_MAIN), extras = ids.slice(MAX_MAIN, MAX_MAIN + MAX_EXTRAS);
      // the same day the app has already (pasted before, or the current split): reuse it
      const want = [...main, ...extras].sort().join();
      const same = ctx.templates.find(t => normName(t.name) === normName(name) && [...t.main, ...t.extras].sort().join() === want);
      if (same) { dayByName.set(normName(name), same.id); fileDays.push(same.id); continue; }
      const id = newDayId(taken, name); taken.add(id);
      const t: DayTemplate = { id, name, main, extras };
      splitTemplates.push(t); templates.set(id, t); dayByName.set(normName(name), id); fileDays.push(id);
    }
    const order: string[] = [];
    for (const x of Array.isArray(fs.order) ? fs.order : []) {
      const d = typeof x === 'string' ? (isRest(x) ? REST : dayByName.get(normName(x))) : undefined;
      if (d) order.push(d); else warn(`Left "${String(x)}" out of the split order: it is not one of the split's days.`);
    }
    const days = order.some(d => d !== REST) ? order : fileDays;
    if (days.length) {
      split = { name: str(fs.name, 60) ?? 'Imported split', days };
      splitIsCurrent = split.name === ctx.split.name && days.join() === ctx.split.days.join();
    } else warn('Ignored the split: it has no days.');
  }
  // then the current split's days, then any other day the app knows
  const known = [...new Set([...ctx.split.days, ...templates.keys()])].filter(d => d !== REST);
  for (const id of known) { const t = templates.get(id); if (t && !dayByName.has(normName(t.name))) dayByName.set(normName(t.name), id); }
  const rotation = split ? split.days : ctx.split.days;
  const labelTemplates: DayTemplate[] = [];
  const dayFor = (name: string | undefined, exIds: string[]): string => {
    if (name && dayByName.has(normName(name))) return dayByName.get(normName(name))!;
    let best: string | null = null, bestN = 0;
    for (const id of new Set(rotation)) {
      const t = templates.get(id); if (!t) continue;
      const n = exIds.filter(x => t.main.includes(x) || t.extras.includes(x)).length;
      if (n > bestN) { best = id; bestN = n; }
    }
    if (best && (!name || bestN >= 2)) return best;
    // a day outside the split: a template named after it, with this workout's exercises
    const label = name ?? 'Other workout';
    const id = newDayId(taken, label); taken.add(id);
    const ids = [...new Set(exIds)].filter(x => !byId.get(x)?.oneOff);
    const t: DayTemplate = { id, name: label, main: ids.slice(0, MAX_MAIN), extras: ids.slice(MAX_MAIN, MAX_MAIN + MAX_EXTRAS) };
    labelTemplates.push(t); templates.set(id, t); dayByName.set(normName(label), id);
    return id;
  };

  // sets
  const fault = (v: unknown): FaultReason | undefined => (v === true ? 'other' : isFaultReason(v) ? v : undefined);
  let dropped = 0;
  const parseSet = (v: unknown, ex: Exercise): SetRow | null => {
    let weight: unknown, reps: unknown, rir: unknown, o: Record<string, unknown> | undefined;
    if (Array.isArray(v)) [weight, reps, rir] = v;
    else if ((o = obj(v))) ({ weight, reps, rir } = o);
    else return null;
    const w = ex.tracking === 'bodyweight_reps' && (weight === null || weight === 0) ? null : conv(cleanNumber(weight, 'weight'));
    const l = o ? cleanNumber(o.left, 'reps') : null, r = o ? cleanNumber(o.right, 'reps') : null;
    const sides = l !== null || r !== null;
    const n = sides ? Math.min(...[l, r].filter((x): x is number => x !== null)) : cleanNumber(reps, 'reps');
    if (n === null || (w === null && ex.tracking !== 'bodyweight_reps' && weight !== null)) return null;
    const set: SetRow = { weight: w, reps: n, rir: cleanNumber(rir, 'rir'), done: true };
    if (sides) set.split = { l, r };
    const f = o ? fault(o.faulty) : undefined;
    if (f) set.fault = f;
    return set;
  };

  // workouts
  const byDate = new Map(ctx.sessions.map(s => [s.date, structuredClone(s)]));
  const touched = new Map<string, Session>();
  const have = new Set(ctx.sessions.flatMap(s => s.entries.map(e => `${s.date}|${e.exerciseId}`)));
  const gyms: string[] = [];
  const stats: HistoryPlan['stats'] = { workouts: 0, entries: 0, sets: 0, duplicates: 0, bodyweightLogged: 0, from: null, to: null };
  for (const w of list) {
    const o = obj(w);
    const date = o?.date;
    if (!o || !isISODate(date)) { warn('Skipped a workout without a valid "YYYY-MM-DD" date.'); continue; }
    if (date > ctx.today) { warn(`Skipped ${date}: it is in the future.`); continue; }
    const entries: Entry[] = [];
    const here = new Map<string, Entry>();
    for (const e of Array.isArray(o.exercises) ? o.exercises : []) {
      const eo = obj(e); if (!eo) continue;
      const c = obj(eo.cardio);
      const ex = resolveExercise(eo, !!c);
      if (!ex) continue;
      const key = `${date}|${ex.id}`;
      const again = here.get(ex.id);
      if (again && !c && again.sets.length) {
        // the same exercise listed twice in one workout: one entry with all its sets
        const raw = Array.isArray(eo.sets) ? eo.sets : [];
        const sets = raw.map(s => parseSet(s, ex)).filter((s): s is SetRow => !!s);
        dropped += raw.length - sets.length;
        again.sets.push(...sets); stats.sets += sets.length;
        continue;
      }
      if (have.has(key)) { stats.duplicates++; continue; }
      if (ex.tracking === 'duration_distance' || c) {
        const minutes = cleanNumber(c?.minutes, 'minutes'), distance = cleanNumber(c?.distance, 'distance');
        if (minutes === null && distance === null) { dropped++; continue; }
        entries.push({ uid: uid(), exerciseId: ex.id, sets: [], cardio: { minutes, distance, avgHr: cleanNumber(c?.avgHr, 'hr'), talk: null, done: true } });
      } else {
        const raw = Array.isArray(eo.sets) ? eo.sets : [];
        const sets = raw.map(s => parseSet(s, ex)).filter((s): s is SetRow => !!s);
        dropped += raw.length - sets.length;
        if (!sets.length) continue;
        const entry: Entry = { uid: uid(), exerciseId: ex.id, sets };
        const wu = Array.isArray(eo.warmup) ? eo.warmup : obj(eo.warmup) ? [obj(eo.warmup)!.weight, obj(eo.warmup)!.reps] : null;
        if (wu) entry.warmup = { weight: conv(cleanNumber(wu[0], 'weight')), reps: cleanNumber(wu[1], 'reps') };
        const side = eo.side === 'one' || eo.side === 'single' ? 'single' : eo.side === 'both' ? 'both' : ex.sides === 'single' ? 'single' : undefined;
        if (side) entry.side = side;
        const n = str(eo.note, 500); if (n) entry.note = n;
        entries.push(entry); here.set(ex.id, entry);
        stats.sets += sets.length;
      }
      have.add(key);
      stats.entries++;
    }
    if (!entries.length) continue;
    let s = touched.get(date) ?? byDate.get(date);
    if (!s) {
      const gym = str(o.gym, 40);
      if (gym && !ctx.gyms.includes(gym) && !gyms.includes(gym)) gyms.push(gym);
      const profile = gym ?? profileForDate(date, ctx.rules) ?? ctx.activeProfile;
      s = { date, dayType: dayFor(str(o.day, 40), entries.map(e => e.exerciseId)), profile, completed: true, entries: [], source: 'import' };
      byDate.set(date, s);
    }
    s.entries.push(...entries);
    touched.set(date, s);
  }
  if (dropped) warn(`Left out ${dropped} set(s) with missing or impossible numbers.`);
  const sessions = [...touched.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  stats.workouts = sessions.length;
  stats.from = sessions[0]?.date ?? null;
  stats.to = sessions[sessions.length - 1]?.date ?? null;

  const bw = new Map<string, BodyweightEntry>();
  const logged = new Set(ctx.bodyweight.map(b => b.date));
  for (const b of Array.isArray(root.bodyweight) ? root.bodyweight : []) {
    const o = obj(b); const weight = conv(cleanNumber(o?.weight, 'bodyweight'));
    if (!o || !isISODate(o.date) || o.date > ctx.today || weight === null) { warn('Skipped a bodyweight entry with a bad date or weight.'); continue; }
    if (logged.has(o.date)) { stats.bodyweightLogged++; continue; }
    bw.set(o.date, { date: o.date, weight });
  }

  // the rotation picks up after the most recent workout that is one of the split's days
  let splitIndex = 0;
  if (split) {
    const all = [...ctx.sessions.filter(s => !touched.has(s.date)), ...sessions].sort((a, b) => (a.date < b.date ? 1 : -1));
    const last = all.find(s => split!.days.includes(s.dayType));
    if (last) splitIndex = (split.days.indexOf(last.dayType) + 1) % split.days.length;
  }

  return {
    sessions, exercises: created, templates: labelTemplates, bodyweight: [...bw.values()], gyms,
    split: splitIsCurrent ? null : split, splitTemplates: splitIsCurrent ? [] : splitTemplates, splitIndex, splitIsCurrent, warnings, stats
  };
}
