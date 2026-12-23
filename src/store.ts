import { useEffect, useState } from 'preact/hooks';
import seedJson from '../data/seed.json';
import * as DB from './db';
import type { BodyweightEntry, CycleState, DayTemplate, DietDay, Entry, Exercise, ExercisePrefs, Region, Seed, Session, Settings, SidesMode, Split } from './types';
import { defaultSettings, applyConfig } from './logic/config';
import { mergeExercises, mergeTemplates, seedTemplate } from './logic/seedMerge';
import { closeWorkouts, currentDayType, finishDay, passRest, skipDay as skipCycleDay, workoutDay } from './logic/cycle';
import { addDays, calendarDay, today } from './logic/dates';
import { emptyDietDay } from './logic/diet';
import { waterDay, type WaterDay } from './logic/water';
import { newEntry, resizeUnstarted } from './logic/sets';
import { renameInSettings } from './logic/gyms';
import { defaultSide, sideGroup, sidesMode } from './logic/sides';
import { REST, cleanSplit, defaultSplit, editRotation, newDayId, presetSplit, splitDays, type Preset, type RotationEdit } from './logic/splits';
import type { HistoryPlan, PlanContext, PromptContext } from './logic/historyImport';
import type { ProgressContext } from './logic/progressPrompt';

export const seed = seedJson as unknown as Seed;
export const regions: Region[] = seed.regions;
export const regionById = new Map(regions.map(r => [r.id, r]));

export interface State {
  ready: boolean;
  exercises: Map<string, Exercise>;
  templates: Map<string, DayTemplate>;
  sessions: Map<string, Session>;
  diet: Map<string, DietDay>;
  bodyweight: BodyweightEntry[];
  settings: Settings;
  cycle: CycleState;
  split: Split;
  lastBackupAt: string | null;
  persisted: boolean | null;
  /** The workout day: changes at 3 am. */
  today: string;
  /** The diet day: changes at midnight. */
  dietToday: string;
}

export const state: State = {
  ready: false,
  exercises: new Map(), templates: new Map(), sessions: new Map(), diet: new Map(), bodyweight: [],
  settings: defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions),
  cycle: { index: 0 }, split: defaultSplit(seed), lastBackupAt: null, persisted: null, today: today(), dietToday: calendarDay()
};

const listeners = new Set<() => void>();
let version = 0;
export function notify() { version++; listeners.forEach(l => l()); }
export function useStore(): State {
  const [, set] = useState(0);
  const seen = version;
  useEffect(() => {
    const l = () => set(version);
    listeners.add(l);
    if (version !== seen) set(version); // changed between render and subscribe
    return () => { listeners.delete(l); };
  }, []);
  return state;
}

export async function init(): Promise<void> {
  const [ex, tpl, sess, diet, bw] = await Promise.all([
    DB.getAll('exercises'), DB.getAll('templates'), DB.getAll('sessions'), DB.getAll('diet'), DB.getAll('bodyweight')
  ]);
  const mergedEx = mergeExercises(seed, ex);
  const mergedTpl = mergeTemplates(seed, tpl);
  await DB.putMany('exercises', mergedEx);
  await DB.putMany('templates', mergedTpl);
  state.exercises = new Map(mergedEx.map(e => [e.id, e]));
  state.templates = new Map(mergedTpl.map(t => [t.id, t]));
  state.sessions = new Map(sess.map(s => [s.date, s]));
  state.diet = new Map(diet.map(d => [d.date, d]));
  state.bodyweight = bw.sort((a, b) => (a.date < b.date ? -1 : 1));
  const stored = await DB.kvGet<Settings>('settings');
  const defaults = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);
  state.settings = stored ? { ...defaults, ...stored, ranges: { ...defaults.ranges, ...stored.ranges } } : defaults;
  // settings from before the water tracker showed the counter whenever a goal was set: keep it on for them
  if (stored && !stored.water && stored.targets.waterGoalMl) state.settings.showWater = true;
  state.cycle = (await DB.kvGet<CycleState>('cycle')) ?? { index: 0 };
  state.split = cleanSplit(await DB.kvGet('split'), new Set(state.templates.keys())) ?? defaultSplit(seed);
  state.lastBackupAt = (await DB.kvGet<string>('lastBackupAt')) ?? null;
  state.today = currentDay();
  if (!state.cycle.since) { state.cycle = { ...state.cycle, since: state.today }; await DB.kvSet('cycle', state.cycle); } // saved before rest days passed by themselves
  await closeEarlierDays();
  state.ready = true;
  notify();
  requestPersist();
}

async function requestPersist() {
  try {
    if (navigator.storage?.persisted) {
      state.persisted = await navigator.storage.persisted();
      if (!state.persisted && navigator.storage.persist) state.persisted = await navigator.storage.persist();
      notify();
    }
  } catch { /* not supported */ }
}

const currentDay = () => workoutDay(state.cycle, [...state.sessions.values()], today(), Date.now());

/**
 * Re-check the dates (the app may stay open past midnight and 3 am). A workout still going keeps its day, so a late
 * session is never split across two dates. Once it is finished, or left alone for a few hours, the new day starts.
 */
export function refreshToday() {
  const c = calendarDay();
  if (c !== state.dietToday) { state.dietToday = c; notify(); }
  const t = currentDay();
  if (t === state.today) return;
  state.today = t;
  void closeEarlierDays();
  notify();
}

/** A day spent resting, as kept in the history. */
const restSession = (date: string): Session => ({ date, dayType: REST, profile: state.settings.activeProfile, completed: true, entries: [], source: 'app' });

/** Save unfinished workouts from earlier days, move the cycle past them and past rest days, and keep each rest day in the history. */
async function closeEarlierDays() {
  const { state: closed, finished } = closeWorkouts(state.split.days, state.cycle, [...state.sessions.values()], state.today);
  const { state: cycle, rested } = passRest(state.split.days, closed, state.today);
  const changed = cycle !== state.cycle;
  state.cycle = cycle;
  const rests = rested.filter(d => { const s = state.sessions.get(d); return !s || (s.dayType === REST && !s.completed); }).map(restSession);
  // in place: a form still open on the workout must not save it as unfinished again
  const saved = finished.map(s => Object.assign(state.sessions.get(s.date)!, { completed: true }));
  for (const s of rests) state.sessions.set(s.date, s);
  const days = [...saved, ...rests];
  if (changed) await DB.kvSet('cycle', cycle);
  if (days.length) await DB.putMany('sessions', structuredClone(days));
}

// ---------- settings ----------
export async function saveSettings(patch: Partial<Settings>) {
  state.settings = { ...state.settings, ...patch };
  await DB.kvSet('settings', state.settings);
  notify();
}

/** Rename a gym in the settings and on every workout logged there, all in one transaction. Returns how many saved workouts changed. */
export async function renameGym(from: string, to: string): Promise<number> {
  const settings = { ...state.settings, ...renameInSettings(state.settings, from, to) };
  // a removed gym with the same name in other letters joins this one
  const moved = [...state.sessions.values()].filter(s => s.profile === from || s.profile.toLowerCase() === to.toLowerCase());
  const tx = (await DB.db()).transaction(['kv', 'sessions'], 'readwrite');
  const saved = new Set(await tx.objectStore('sessions').getAllKeys()); // today's workout may not be saved yet
  const write = moved.filter(s => saved.has(s.date));
  for (const s of write) void tx.objectStore('sessions').put({ ...structuredClone(s), profile: to });
  void tx.objectStore('kv').put(settings, 'settings');
  await tx.done;
  for (const s of moved) s.profile = to;
  state.settings = settings;
  notify();
  return write.length;
}

/** Change the default set count, and apply it to today's workout if nothing is logged in it yet. */
export async function setDefaultSets(n: 2 | 3) {
  await saveSettings({ defaultSets: n });
  const s = state.sessions.get(state.today);
  if (!s || s.completed) return;
  resizeUnstarted(s, n);
  if (await (await DB.db()).get('sessions', s.date)) await saveSession(s); // only persist if it was saved already
  else notify();
}

export async function importConfig(raw: unknown): Promise<string[]> {
  const r = applyConfig(state.settings, raw);
  state.settings = r.settings;
  await DB.kvSet('settings', state.settings);
  for (const e of r.bodyweight) await putBodyweight(e, false);
  notify();
  return r.warnings;
}

// ---------- exercises / templates ----------
export async function saveExercise(e: Exercise) {
  state.exercises.set(e.id, e);
  await DB.put('exercises', e);
  notify();
}
export function prefsFor(id: string): ExercisePrefs { return state.settings.exercisePrefs[id] ?? {}; }
/** Pass undefined for a field to go back to its default. */
export async function savePrefs(id: string, patch: ExercisePrefs) {
  const next = Object.fromEntries(Object.entries({ ...prefsFor(id), ...patch }).filter(([, v]) => v !== undefined && v !== ''));
  const all = { ...state.settings.exercisePrefs, [id]: next as ExercisePrefs };
  if (!Object.keys(next).length) delete all[id];
  await saveSettings({ exercisePrefs: all });
}
export function sidesFor(id: string): SidesMode { return sidesMode(state.exercises.get(id), prefsFor(id)); }
/** Matches entries that share an entry's side group (both sides vs one side). */
export function sameSideAs(entry: Entry): (e: Entry) => boolean {
  const mode = sidesFor(entry.exerciseId), group = sideGroup(entry, mode);
  return e => sideGroup(e, mode) === group;
}
export async function toggleFavorite(id: string) {
  const e = state.exercises.get(id); if (!e) return;
  await saveExercise({ ...e, favorite: !e.favorite });
}
export async function saveTemplate(t: DayTemplate) {
  state.templates.set(t.id, t);
  await DB.put('templates', t);
  notify();
}
export async function resetTemplate(id: string) {
  const t = seedTemplate(seed, id); if (t) await saveTemplate(t);
}
export function bankList(): Exercise[] { return [...state.exercises.values()]; }

// ---------- cycle / sessions ----------
export function todayDayType(): string { return currentDayType(state.split.days, state.cycle, state.today); }

// ---------- split ----------
/** Today's session is rebuilt from the new rotation unless work was already logged. */
function dropUnstartedToday(dayOffToo = false) {
  const s = state.sessions.get(state.today);
  if (s && (!s.completed || (dayOffToo && s.dayType === REST)) && !hasLoggedWork(s)) { state.sessions.delete(s.date); void DB.del('sessions', s.date); }
}
export async function saveSplit(split: Split, index = state.cycle.index) {
  state.split = split;
  const { since } = state.cycle;
  // a position kept from earlier days counts from today, in case it is a rest day now
  state.cycle = { ...state.cycle, index, since: since && since > state.today ? since : state.today };
  await DB.kvSet('split', split);
  await DB.kvSet('cycle', state.cycle);
  dropUnstartedToday();
  notify();
}
export async function renameSplit(name: string) {
  const n = name.trim(); if (!n) return;
  await saveSplit({ ...state.split, name: n.slice(0, 60) });
}
export async function editSplit(e: RotationEdit) {
  const r = editRotation(state.split.days, state.cycle.index, e);
  await saveSplit({ ...state.split, days: r.days }, r.index);
}
/** A new, empty day template, added to the end of the rotation. Returns its id. */
export async function createDay(name: string): Promise<string> {
  const id = newDayId(new Set(state.templates.keys()), name);
  await saveTemplate({ id, name: name.trim().slice(0, 40) || 'New day', main: [], extras: [] });
  await editSplit({ op: 'add', day: id });
  return id;
}
/** Replace the split with a preset, or with the bundled default when none is given. Starts at day 1. */
export async function usePreset(p: Preset | null) {
  if (!p) { await saveSplit(defaultSplit(seed), 0); return; }
  const r = presetSplit(p, new Set(state.exercises.keys()));
  await DB.putMany('templates', r.templates);
  for (const t of r.templates) state.templates.set(t.id, t);
  await saveSplit(r.split, 0);
}
/** Days in the split, each once, rest last. */
export function dayChoices(): string[] {
  const d = splitDays(state.split);
  return [...d.filter(x => x !== 'rest'), ...d.filter(x => x === 'rest')];
}

export async function setOverride(dayType: string | null) {
  const s = state.sessions.get(state.today), wasOff = !!s?.completed && s.dayType === REST;
  dropUnstartedToday(true); // also a day off, to train after all
  refreshToday();
  // doing the next day after all on a day off: finishing it has to move the cycle on
  state.cycle = dayType ? { ...state.cycle, override: { date: state.today, dayType } } : { index: state.cycle.index, since: wasOff ? state.today : state.cycle.since };
  await DB.kvSet('cycle', state.cycle);
  notify();
}

export function hasLoggedWork(s: Session): boolean {
  return s.entries.some(e => e.sets.some(x => x.done) || e.cardio?.done);
}

/** A fresh entry that starts on the side used last time. */
export function makeEntry(ex: Exercise, extra = false): Entry {
  const entry = newEntry(ex, extra, state.settings.defaultSets === 2 ? 2 : 3);
  const side = defaultSide([...state.sessions.values()], ex.id, ex.tracking === 'duration_distance' ? 'both' : sidesFor(ex.id));
  return side ? { ...entry, side } : entry;
}

/** Today's session, built from the template if it does not exist yet (not saved until edited). */
export function todaySession(): Session {
  const existing = state.sessions.get(state.today);
  if (existing) return existing;
  const dayType = todayDayType();
  const tpl = state.templates.get(dayType);
  const entries: Entry[] = [];
  for (const id of tpl?.main ?? []) { const ex = state.exercises.get(id); if (ex) entries.push(makeEntry(ex)); }
  const s: Session = { date: state.today, dayType, profile: state.settings.activeProfile, completed: false, entries, source: 'app' };
  state.sessions.set(s.date, s);
  return s;
}

export async function saveSession(s: Session) {
  s.changedAt = Date.now();
  state.sessions.set(s.date, s);
  await DB.put('sessions', structuredClone(s));
  notify();
}

export async function deleteSession(date: string) {
  state.sessions.delete(date);
  await DB.del('sessions', date);
  notify();
}

export async function completeSession(s: Session) {
  await saveSession({ ...s, completed: true });
  state.cycle = finishDay(state.split.days, state.cycle, s.date, s.dayType);
  await DB.kvSet('cycle', state.cycle);
  notify();
  refreshToday();
}

export async function reopenSession(s: Session) { await saveSession({ ...s, completed: false }); }

/** Skip today's day without logging it: the cycle moves on and today shows the next day. */
export async function skipToday() {
  state.cycle = { ...skipCycleDay(state.split.days, state.cycle, state.today), since: state.today };
  await DB.kvSet('cycle', state.cycle);
  dropUnstartedToday();
  notify();
}

/** Take today off: it is kept as rest, and the cycle moves on as if today's day had been done, so the next day is up tomorrow. */
export async function takeDayOff() {
  state.cycle = { ...skipCycleDay(state.split.days, state.cycle, state.today), since: addDays(state.today, 1) };
  await DB.kvSet('cycle', state.cycle);
  await saveSession(restSession(state.today));
}

export async function setCycleIndex(index: number) {
  state.cycle = { index, since: state.today };
  await DB.kvSet('cycle', state.cycle);
  dropUnstartedToday(true);
  notify();
}

export async function importSessions(list: Session[]) {
  await DB.putMany('sessions', list);
  for (const s of list) state.sessions.set(s.date, s);
  notify();
}

// ---------- past workouts ----------
/** What the history prompt tells the AI about this app. */
export function historyPromptContext(): PromptContext {
  const st = state.settings;
  return {
    bank: bankList(), regionIds: regions.map(r => r.id), unit: st.weightUnit, distanceUnit: st.distanceUnit,
    gyms: st.gymProfiles, split: { name: state.split.name, days: state.split.days.map(d => (d === 'rest' ? 'Rest' : state.templates.get(d)?.name ?? d)) }
  };
}
/** What the planner checks pasted history against. Unstarted sessions don't count as logged. */
export function historyPlanContext(): PlanContext {
  const st = state.settings;
  return {
    bank: bankList(), templates: [...state.templates.values()], split: state.split,
    sessions: [...state.sessions.values()].filter(s => s.completed || hasLoggedWork(s)), bodyweight: state.bodyweight,
    regionIds: new Set(regions.map(r => r.id)), unit: st.weightUnit, gyms: st.gymProfiles,
    activeProfile: st.activeProfile, rules: st.importRules.profileByDate, today: state.today
  };
}
/** Save a planned history import. */
export async function importHistory(plan: HistoryPlan) {
  if (plan.exercises.length) { await DB.putMany('exercises', plan.exercises); for (const e of plan.exercises) state.exercises.set(e.id, e); }
  const tpl = [...plan.templates, ...(plan.split ? plan.splitTemplates : [])];
  if (tpl.length) { await DB.putMany('templates', tpl); for (const t of tpl) state.templates.set(t.id, t); }
  if (plan.gyms.length) {
    state.settings = { ...state.settings, gymProfiles: [...state.settings.gymProfiles, ...plan.gyms] };
    await DB.kvSet('settings', state.settings);
  }
  for (const e of plan.bodyweight) await putBodyweight(e, false);
  if (plan.sessions.length) await DB.putMany('sessions', plan.sessions);
  for (const s of plan.sessions) state.sessions.set(s.date, s);
  if (plan.split) await saveSplit(plan.split, plan.splitIndex);
  else notify();
}

/** Everything the "Ask AI about my progress" summary reads. */
export function progressContext(): ProgressContext {
  return {
    today: state.today, sessions: [...state.sessions.values()], exercises: state.exercises, templates: state.templates,
    split: state.split, regions, windowDays: seed.defaultTargets.windowDays, bodyweight: state.bodyweight, diet: state.diet,
    settings: state.settings, sideMode: sidesFor
  };
}

// ---------- diet / bodyweight ----------
export function dietDay(date: string): DietDay { return state.diet.get(date) ?? emptyDietDay(date); }
/** The kind of day a date is for water goals: what was trained, or for today what the split has planned. */
export function waterDayOn(date: string): WaterDay {
  const s = state.sessions.get(date);
  if (s && (s.completed || hasLoggedWork(s))) return waterDay(s.dayType, s.entries.map(e => e.exerciseId), state.exercises);
  if (date !== state.today && date !== state.dietToday) return waterDay(null, [], state.exercises);
  // while a workout runs past midnight this is the next day: count on that workout being saved
  const closed = closeWorkouts(state.split.days, state.cycle, [...state.sessions.values()], date).state;
  const planned = currentDayType(state.split.days, passRest(state.split.days, closed, date).state, date);
  return waterDay(planned, state.templates.get(planned)?.main ?? [], state.exercises);
}
export async function saveDietDay(d: DietDay) {
  state.diet.set(d.date, d);
  notify(); // before the write, so quick taps on a counter show at once
  await DB.put('diet', structuredClone(d));
}
export async function putBodyweight(e: BodyweightEntry, doNotify = true) {
  state.bodyweight = [...state.bodyweight.filter(x => x.date !== e.date), e].sort((a, b) => (a.date < b.date ? -1 : 1));
  await DB.put('bodyweight', e);
  if (doNotify) notify();
}
export async function deleteBodyweight(date: string) {
  state.bodyweight = state.bodyweight.filter(x => x.date !== date);
  await DB.del('bodyweight', date);
  notify();
}

// ---------- backup ----------
export async function exportBackup(): Promise<Blob> {
  const b = await DB.exportAll();
  state.lastBackupAt = b.exportedAt;
  await DB.kvSet('lastBackupAt', b.exportedAt);
  notify();
  return new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' });
}
export async function restoreBackup(raw: unknown) {
  await DB.restoreAll(raw as DB.Backup);
  await init();
}
