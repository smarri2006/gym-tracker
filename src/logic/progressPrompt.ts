/**
 * "Ask AI about my progress": a compact text summary of training, muscle volume, bodyweight and diet,
 * with a prompt that has any AI chat give an overview and data-backed tips, then answer questions.
 * Pure: no DOM, no storage. Nothing is sent anywhere; the user copies and pastes it.
 */
import type { BodyweightEntry, DayTemplate, DietDay, Exercise, Region, Session, SetRow, Settings, SidesMode, Split } from '../types';
import { addDays, daysBetween } from './dates';
import { compareWeight, topSet, workingSets } from './sets';
import { fmtReps, sideGroup, type SideGroup } from './sides';
import { regionStatus, scoreRegions } from './scoring';
import { movingAverage, weeklyChange } from './bodyweight';
import { dayHitsTargets, dietTotals, streak } from './diet';
import { fmtNum } from './validate';

export interface ProgressContext {
  today: string;
  sessions: Session[];
  exercises: Map<string, Exercise>;
  templates: Map<string, DayTemplate>;
  split: Split;
  regions: Region[];
  /** Length of the muscle-volume window, in days. */
  windowDays: number;
  bodyweight: BodyweightEntry[];
  diet: Map<string, DietDay>;
  settings: Pick<Settings, 'weightUnit' | 'bodyweightUnit' | 'distanceUnit' | 'gender' | 'trackDiet' | 'targets' | 'diet'
    | 'ranges' | 'optionalRegions' | 'weeklyGainThreshold' | 'safetyCues'>;
  /** How an exercise can be done, with the user's own choice applied. */
  sideMode: (exerciseId: string) => SidesMode;
}

/** How far back exercise trends look. */
export const LOOKBACK_DAYS = 84;
const MAX_EXERCISES = 30;

const logged = (s: Session) => s.entries.some(e => e.sets.some(x => x.done) || e.cardio?.done);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const signed = (n: number, d = 1) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmtNum(Math.abs(n), d)}`;
/** Estimated one-rep max (Epley). Only meaningful for weighted sets of up to about 20 reps. */
export const e1rm = (s: SetRow): number | null =>
  s.weight !== null && s.weight > 0 && s.reps !== null && s.reps > 0 && s.reps <= 20 ? s.weight * (1 + s.reps / 30) : null;

function fmtSet(s: SetRow, ex: Exercise): string {
  const reps = fmtReps(s);
  if (ex.tracking === 'bodyweight_reps') return s.weight ? `BW+${fmtNum(s.weight)}×${reps}` : `BW×${reps}`;
  if (ex.tracking === 'assisted_reps') return `assist ${fmtNum(s.weight ?? 0)}×${reps}`;
  return `${fmtNum(s.weight ?? 0)}×${reps}`;
}

interface Point { date: string; top: SetRow; sets: number; faulty: number; rir: number[] }

export function progressSummary(ctx: ProgressContext): string {
  const { today, settings: st } = ctx;
  const u = st.weightUnit;
  const out: string[] = [];
  const dayName = (id: string) => (id === 'rest' ? 'Rest' : ctx.templates.get(id)?.name ?? id);
  const sessions = ctx.sessions.filter(s => s.date <= today && logged(s)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const from = addDays(today, -(LOOKBACK_DAYS - 1));
  const recent = sessions.filter(s => s.date >= from);
  const first = sessions[0]?.date;

  out.push(`Date: ${today}. Weights in ${u}, distances in ${st.distanceUnit}. Gender: ${st.gender}.`);
  out.push(`Split: ${ctx.split.name}, a ${ctx.split.days.length}-day rotation: ${ctx.split.days.map(dayName).join(' → ')}.`);
  if (st.safetyCues.enabled) out.push(`Rep cap set in the app: ${st.safetyCues.repCap}.`);

  // ---------- training ----------
  out.push('', '## Training');
  if (!first) out.push('No workouts logged yet.');
  else {
    const last = sessions[sessions.length - 1].date;
    out.push(`${sessions.length} workouts logged since ${first}. Last one ${last} (${daysBetween(last, today)} days ago).`);
    const perWeek = (days: number) => {
      const span = Math.min(days, daysBetween(first, today) + 1);
      const n = sessions.filter(s => s.date >= addDays(today, -(days - 1))).length;
      return fmtNum(n / (span / 7), 1);
    };
    out.push(`Workouts per week: ${perWeek(28)} over the last 4 weeks, ${perWeek(LOOKBACK_DAYS)} over the last 12.`);
    const four = sessions.filter(s => s.date >= addDays(today, -27));
    const order = [...new Set([...ctx.split.days.filter(d => d !== 'rest'), ...four.map(s => s.dayType)])];
    const byDay = order.map(d => `${dayName(d)} ${four.filter(s => s.dayType === d).length}`);
    if (four.length) out.push(`Last 4 weeks, workouts per split day: ${byDay.join(', ')}.`);
    let total = 0, faulty = 0;
    for (const s of recent) for (const e of s.entries) {
      const w = workingSets(e, ctx.exercises.get(e.exerciseId));
      total += w.length; faulty += w.filter(x => x.fault).length;
    }
    if (total) out.push(`Last 12 weeks: ${total} working sets, ${faulty} marked faulty (bad reps, too heavy or partials).`);
  }

  // ---------- exercises ----------
  const gyms = new Set(sessions.map(s => s.profile));
  const groups = new Map<string, { ex: Exercise; side: SideGroup; gym: string; pts: Point[] }>();
  const cardio = new Map<string, { ex: Exercise; n: number; minutes: number; distance: number }>();
  for (const s of sessions) for (const e of s.entries) {
    const ex = ctx.exercises.get(e.exerciseId); if (!ex) continue;
    if (ex.tracking === 'duration_distance' || e.cardio) {
      if (e.cardio?.done && s.date >= addDays(today, -27)) {
        const c = cardio.get(ex.id) ?? { ex, n: 0, minutes: 0, distance: 0 };
        c.n++; c.minutes += e.cardio.minutes ?? 0; c.distance += e.cardio.distance ?? 0;
        cardio.set(ex.id, c);
      }
      continue;
    }
    const top = topSet(e, ex); if (!top) continue;
    const side = sideGroup(e, ctx.sideMode(ex.id));
    const gym = gyms.size > 1 ? s.profile : '';
    const key = `${ex.id}|${side}|${gym}`;
    const g = groups.get(key) ?? { ex, side, gym, pts: [] };
    const w = workingSets(e, ex);
    g.pts.push({ date: s.date, top, sets: w.length, faulty: w.filter(x => x.fault).length, rir: w.map(x => x.rir).filter((r): r is number => r !== null) });
    groups.set(key, g);
  }
  const lines = [...groups.values()]
    .map(g => ({ ...g, rec: g.pts.filter(p => p.date >= from) }))
    .filter(g => g.rec.length)
    .sort((a, b) => b.rec.length - a.rec.length || a.ex.name.localeCompare(b.ex.name));
  if (lines.length) {
    out.push('', `## Exercises, last 12 weeks (top set = heaviest good set, weight×reps${gyms.size > 1 ? '; split by gym, as equipment differs' : ''})`);
    for (const g of lines.slice(0, MAX_EXERCISES)) {
      const { ex, rec } = g;
      const name = `${ex.name}${g.side === 'single' ? ' (one side, per side)' : ''}${g.gym ? ` at ${g.gym}` : ''}`;
      const a = rec[0], z = rec[rec.length - 1];
      const parts = [`${rec.length} session${rec.length === 1 ? '' : 's'}`];
      parts.push(rec.length > 1 ? `top set ${fmtSet(a.top, ex)} (${a.date}) → ${fmtSet(z.top, ex)} (${z.date})` : `top set ${fmtSet(z.top, ex)} (${z.date})`);
      const better = (p: Point, b: Point) => {
        const c = compareWeight(p.top.weight ?? 0, b.top.weight ?? 0, ex);
        return c > 0 || (c === 0 && (p.top.reps ?? 0) > (b.top.reps ?? 0));
      };
      const best = g.pts.reduce((b, p) => (better(p, b) ? p : b));
      if (better(best, z)) parts.push(`best ever ${fmtSet(best.top, ex)} (${best.date})`);
      if (ex.tracking === 'weight_reps') {
        const ea = e1rm(a.top), ez = e1rm(z.top);
        if (rec.length > 1 && ea && ez) parts.push(`est. 1RM ${fmtNum(ea, 0)} → ${fmtNum(ez, 0)} (${signed(((ez - ea) / ea) * 100, 0)}%)`);
        if (rec.length >= 4) {
          const peak = (ps: Point[]) => Math.max(...ps.map(p => e1rm(p.top) ?? 0));
          if (peak(rec.slice(-3)) <= peak(rec.slice(0, -3))) parts.push('no new est. 1RM best in the last 3 sessions');
        }
      }
      if (rec.length > 2) parts.push(`last 3: ${rec.slice(-3).map(p => fmtSet(p.top, ex)).join(', ')}`);
      const rir = rec.flatMap(p => p.rir);
      if (rir.length) parts.push(`avg RIR ${fmtNum(rir.reduce((x, y) => x + y, 0) / rir.length, 1)}`);
      const per = rec.reduce((x, p) => x + p.sets, 0) / rec.length;
      parts.push(`${fmtNum(per, 1)} set${per === 1 ? '' : 's'} per session`);
      const f = rec.reduce((x, p) => x + p.faulty, 0);
      if (f) parts.push(`${f} faulty set${f === 1 ? '' : 's'}`);
      out.push(`- ${name}: ${parts.join('; ')}`);
    }
    if (lines.length > MAX_EXERCISES) out.push(`- …and ${lines.length - MAX_EXERCISES} less frequent exercises.`);
  }
  if (cardio.size) {
    out.push('', '## Cardio, last 4 weeks');
    for (const c of cardio.values()) {
      out.push(`- ${c.ex.name}: ${c.n} session${c.n === 1 ? '' : 's'}, ${fmtNum(c.minutes, 0)} min${c.distance ? `, ${fmtNum(c.distance, 1)} ${st.distanceUnit}` : ''}`);
    }
  }

  // ---------- muscle volume ----------
  if (first) {
    const W = ctx.windowDays;
    const ends = [0, 1, 2, 3].map(k => addDays(today, -k * W)).filter((end, k) => k === 0 || addDays(end, -(W - 1)) >= first);
    const scores = ends.map(end => scoreRegions(sessions, ctx.exercises, end, W));
    const rows: string[] = [];
    for (const r of ctx.regions) {
      const range = st.ranges[r.id];
      const optional = st.optionalRegions.includes(r.id);
      const now = scores[0][r.id]?.score ?? 0;
      const status = regionStatus(now, range, optional);
      if (!range || status === 'neutral') continue;
      const avg = scores.reduce((x, s) => x + (s[r.id]?.score ?? 0), 0) / scores.length;
      const label = status === 'in' ? 'in range' : status;
      rows.push(`- ${r.name}${optional ? ' (optional)' : ''}: ${fmtNum(now, 1)}${scores.length > 1 ? ` (avg ${fmtNum(avg, 1)})` : ''}, target ${range[0]}–${range[1]}, ${label}`);
    }
    if (rows.length) {
      out.push('', `## Muscle volume: weighted sets in the last ${W} days${ends.length > 1 ? ` (avg = average of the last ${ends.length} ${W}-day windows)` : ''}`);
      out.push(...rows);
    }
  }

  // ---------- bodyweight ----------
  const bw = [...ctx.bodyweight].filter(b => b.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  out.push('', `## Bodyweight (${st.bodyweightUnit})`);
  if (!bw.length) out.push('Not logged.');
  else {
    const ma = movingAverage(bw);
    const at = (date: string) => [...ma].reverse().find(p => p.date <= date)?.avg;
    const last = bw[bw.length - 1], now = ma[ma.length - 1].avg;
    out.push(`Latest ${fmtNum(last.weight)} (${last.date}); 7-day average ${fmtNum(now)}. ${bw.length} entries since ${bw[0].date}.`);
    const wk = weeklyChange(bw, today);
    if (wk !== null) out.push(`Trend over the last 3 weeks: ${signed(wk, 2)} per week.`);
    const changes = ([[28, '4 weeks'], [LOOKBACK_DAYS, '12 weeks']] as const)
      .map(([d, l]) => { const then = at(addDays(today, -d)); return then === undefined ? null : `${signed(now - then)} over ${l}`; })
      .filter(Boolean);
    if (changes.length) out.push(`Change in the 7-day average: ${changes.join(', ')}.`);
    if (st.weeklyGainThreshold != null) out.push(`Weekly gain alert set at ${fmtNum(st.weeklyGainThreshold)} per week.`);
  }

  // ---------- diet ----------
  if (st.trackDiet) {
    out.push('', '## Diet, last 4 weeks');
    const { calories, proteinG } = st.targets;
    const days = [...Array(28)].map((_, i) => ctx.diet.get(addDays(today, -i)))
      .filter((d): d is DietDay => !!d && (Object.values(d.checked).some(Boolean) || Object.values(d.free).some(f => f.kcal || f.proteinG)));
    out.push(`Targets: ${calories != null ? `${fmtNum(calories, 0)} kcal` : 'no calorie target'}, ${proteinG != null ? `${fmtNum(proteinG, 0)} g protein` : 'no protein target'} per day.`);
    if (!days.length) out.push('No days logged.');
    else {
      const t = days.map(d => dietTotals(d, st.diet.items));
      const avg = (k: 'kcal' | 'proteinG') => t.reduce((x, y) => x + y[k], 0) / t.length;
      out.push(`${days.length} days logged; on those days, average ${fmtNum(avg('kcal'), 0)} kcal and ${fmtNum(avg('proteinG'), 0)} g protein.`);
      if (calories != null || proteinG != null) {
        const hit = days.filter(d => dayHitsTargets(d, st)).length;
        out.push(`Days at or near target (within 5%): ${hit} of ${days.length}. Current streak: ${plural(streak(ctx.diet, st, today), 'day')}.`);
      }
    }
  }
  return out.join('\n');
}

export function progressPrompt(ctx: ProgressContext): string {
  return `I track my training in a workout app. Below is a summary of my data from it. Help me understand my progress and what to do next.

Start without waiting for a question:
1. A short overview: what's going well, what's stalling or slipping, and anything in the data that looks off or inconsistent.
2. 3-5 practical tips based on my data. Cover what applies: progression (weight, reps, effort), exercises that have stalled, muscles under or over their target range, how often I train and whether I'm following my split, recovery, and my bodyweight trend${ctx.settings.trackDiet ? ' and nutrition (calories and protein against my targets)' : ''}. For each tip, name the numbers it's based on.
3. Then ask what I'd like to dig into, and answer my follow-up questions from the data.

How to read the data:
- Top set: the heaviest good set in a workout, weight×reps. Sets I marked faulty (bad reps, too heavy, partials) are left out of top sets and counted separately.
- Est. 1RM uses the Epley formula, weight × (1 + reps/30), to compare sets with different reps.
- RIR: reps in reserve, 0-3. 0 means I couldn't have done another rep.
- "One side" exercises are done one arm or leg at a time; weight and reps are per side. "a/b" reps are left/right.
- BW: bodyweight exercise. "assist": the weight is assistance, so a lower number means stronger.
- Muscle volume: each working set counts 1 for the main muscles and 0.5 for secondary ones, over a rolling window, compared with my target range.

Keep it practical, honest and encouraging, in plain language. Use only the numbers below; if something is missing or too sparse to judge, say so rather than guess. Keep replies short unless I ask for detail. For pain or injury, suggest seeing a professional rather than training through it.

My data:

${progressSummary(ctx)}`;
}
