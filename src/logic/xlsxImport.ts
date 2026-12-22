import type { Entry, Exercise, ProfileRule, Session } from '../types';
import { isISODate, toISODate } from './dates';
import { profileForDate } from './config';
import { cleanNumber } from './validate';
import { uid } from './sets';

/** A cell value as handed over by the spreadsheet adapter. Error cells arrive as null. */
export type CellValue = number | string | boolean | Date | null;
export interface Merge { s: { r: number; c: number }; e: { r: number; c: number } }
export interface RawSheet { name: string; rows: CellValue[][]; merges: Merge[] }

export interface ParsedSet { weight: number; reps: number }
export interface ParsedExercise { name: string; warmup: number | null; sets: ParsedSet[] }
export interface ParsedRow { date: string; exercises: ParsedExercise[] }
export interface ParsedSheet {
  name: string;
  headers: { col: number; name: string }[];
  rows: ParsedRow[];
  skippedRows: number;
  droppedSets: number;
}

const HEADER_ROW = 2; // spreadsheet row 3

export function normName(s: string): string { return s.toLowerCase().replace(/[^a-z0-9]/g, ''); }

/** The words of an exercise name, singular and in a fixed order, so "Machine Lateral Raises" equals "Lateral Raise (Machine)". */
export function nameWords(s: string): string {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(w => w.replace(/([^s])s$/, '$1')).sort().join(' ');
}
const EQUIPMENT_LABEL = /^(machine|cables?|dumbbells?|barbell|ez[ -]?bar|bodyweight)$/i;

/** Header text: first line only, and any trailing "(muscle label)" removed. Equipment in brackets is part of the name. */
export function headerName(v: CellValue): string | null {
  if (typeof v !== 'string') return null;
  const first = v.split(/\r?\n/)[0].replace(/\(([^)]*)\)\s*$/, (all, label: string) => (EQUIPMENT_LABEL.test(label.trim()) ? all : '')).trim();
  return first || null;
}

/** Interpret a column-A cell as a real calendar date, or null. */
export function cellDate(v: CellValue): string | null {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    const y = v.getFullYear();
    return y >= 1990 && y <= 2100 ? toISODate(v) : null;
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 32874 || v > 73051) return null; // 1990-01-01 .. 2099-12-31 as Excel serials
    const ms = Math.round((Math.floor(v) - 25569) * 86400000);
    const d = new Date(ms);
    return toISODate(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (isISODate(s)) return s;
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
    if (m) {
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      const iso = `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
      return isISODate(iso) ? iso : null;
    }
  }
  return null;
}

function findHeaders(sheet: RawSheet): { col: number; name: string }[] {
  const row = sheet.rows[HEADER_ROW] ?? [];
  const fromMerges = sheet.merges
    .filter(m => m.s.r <= HEADER_ROW && m.e.r >= HEADER_ROW && m.s.c > 0)
    .map(m => ({ col: m.s.c, name: headerName(sheet.rows[m.s.r]?.[m.s.c] ?? null) }))
    .filter((h): h is { col: number; name: string } => !!h.name);
  if (fromMerges.length) return dedupeCols(fromMerges);
  const out: { col: number; name: string }[] = [];
  row.forEach((v, c) => { const n = c > 0 ? headerName(v) : null; if (n) out.push({ col: c, name: n }); });
  return dedupeCols(out);
}
function dedupeCols(h: { col: number; name: string }[]) {
  const seen = new Set<number>();
  return h.filter(x => (seen.has(x.col) ? false : (seen.add(x.col), true))).sort((a, b) => a.col - b.col);
}

/**
 * Parse one sheet. Layout: column A = date; row 3 = merged exercise headers.
 * For header column c0: warmup = c0; sets = (c0+1,c0+2), (c0+3,c0+4), (c0+5,c0+6).
 * c0+7 and c0+8 (old volume columns) are ignored. Invalid cells make an empty set.
 */
export function parseSheet(sheet: RawSheet): ParsedSheet {
  const headers = findHeaders(sheet);
  const rows: ParsedRow[] = [];
  let skippedRows = 0, droppedSets = 0;
  for (let r = HEADER_ROW + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? [];
    if (row.every(v => v === null || v === '' || v === undefined)) continue;
    const date = cellDate(row[0] ?? null);
    if (!date) { skippedRows++; continue; }
    const exercises: ParsedExercise[] = [];
    for (const h of headers) {
      const warmup = cleanNumber(row[h.col] ?? null, 'weight');
      const sets: ParsedSet[] = [];
      for (let i = 0; i < 3; i++) {
        const wRaw = row[h.col + 1 + i * 2] ?? null;
        const rRaw = row[h.col + 2 + i * 2] ?? null;
        const weight = cleanNumber(wRaw, 'weight');
        const reps = cleanNumber(rRaw, 'reps');
        if (weight !== null && reps !== null) sets.push({ weight, reps });
        else if (!isBlank(wRaw) || !isBlank(rRaw)) droppedSets++;
      }
      if (sets.length) exercises.push({ name: h.name, warmup, sets });
    }
    if (exercises.length) rows.push({ date, exercises });
  }
  return { name: sheet.name, headers, rows, skippedRows, droppedSets };
}
function isBlank(v: CellValue | undefined) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }

/** Old-tracker header names that differ from bank names. */
export const ALIASES: Record<string, string> = {
  seatedrows: 'seated_row',
  reardeltflies: 'rear_delt_fly',
  lateralraises: 'lateral_raise',
  dumbbellpreachercurls: 'preacher_curl',
  hammercurls: 'hammer_curl',
  tricepcableextensions: 'triceps_pushdown',
  tricepspress: 'tricep_press_machine',
  triceppress: 'tricep_press_machine',
  shrugs: 'shrug',
  wristcurls: 'wrist_curl',
  legcurls: 'seated_leg_curl',
  calfraises: 'standing_calf_raise',
  bulgariansplitsquats: 'bulgarian_split_squat',
  seatedcalfraises: 'seated_calf_raise'
};
/** Aliases the user should confirm in the review screen. */
export const CONFIRM_ALIASES = new Set(['tricepcableextensions']);

export function resolveName(name: string, bank: Exercise[]): { id: string | null; confirm: boolean } {
  const n = normName(name);
  if (ALIASES[n]) return { id: ALIASES[n], confirm: CONFIRM_ALIASES.has(n) };
  const hit = bank.find(e => normName(e.name) === n || normName(e.id) === n)
    ?? bank.find(e => normName(e.name) === n.replace(/s$/, '') || normName(e.id) === n.replace(/s$/, ''))
    ?? bank.find(e => nameWords(e.name) === nameWords(name));
  return { id: hit?.id ?? null, confirm: false };
}

export function guessDayType(sheetName: string): string | null {
  const s = sheetName.toLowerCase();
  if (/chest|back/.test(s)) return 'chest_back';
  if (/leg/.test(s)) return 'legs';
  if (/shoulder|arm/.test(s)) return 'arms_shoulders';
  return null;
}

export interface ImportPlan {
  sessions: Session[];          // sessions to write (new or merged with existing)
  stats: { sessions: number; entries: number; sets: number; duplicates: number; unmapped: number; byProfile: Record<string, number> };
}

/**
 * Turn parsed sheets into sessions. Idempotent: an (date, exercise) pair that already
 * exists in `existing` (or earlier in this import) is skipped.
 */
export function planImport(
  sheets: ParsedSheet[], sheetDay: Record<string, string | null>, nameMap: Record<string, string | null>,
  rules: ProfileRule[], fallbackProfile: string, existing: Session[]
): ImportPlan {
  const byDate = new Map(existing.map(s => [s.date, structuredClone(s)]));
  const touched = new Map<string, Session>();
  const have = new Set(existing.flatMap(s => s.entries.map(e => `${s.date}|${e.exerciseId}`)));
  const stats: ImportPlan['stats'] = { sessions: 0, entries: 0, sets: 0, duplicates: 0, unmapped: 0, byProfile: {} };

  for (const sh of sheets) {
    const dayType = sheetDay[sh.name];
    if (!dayType) continue;
    for (const row of sh.rows) {
      for (const pe of row.exercises) {
        const exId = nameMap[pe.name];
        if (!exId) { stats.unmapped++; continue; }
        const key = `${row.date}|${exId}`;
        if (have.has(key)) { stats.duplicates++; continue; }
        have.add(key);
        let s = touched.get(row.date) ?? byDate.get(row.date);
        if (!s) {
          const profile = profileForDate(row.date, rules) ?? fallbackProfile;
          s = { date: row.date, dayType, profile, completed: true, entries: [], source: 'import' };
          byDate.set(row.date, s);
        }
        touched.set(row.date, s);
        const entry: Entry = {
          uid: uid(), exerciseId: exId,
          warmup: { weight: pe.warmup, reps: null },
          sets: pe.sets.map(x => ({ weight: x.weight, reps: x.reps, rir: null, done: true }))
        };
        s.entries.push(entry);
        stats.entries++; stats.sets += entry.sets.length;
      }
    }
  }
  for (const s of touched.values()) stats.byProfile[s.profile] = (stats.byProfile[s.profile] ?? 0) + 1;
  stats.sessions = touched.size;
  return { sessions: [...touched.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), stats };
}
