/**
 * Strict numeric parsing for form fields. Anything that is not a plain
 * non-negative decimal number is rejected (returns NaN), so text, blanks
 * and spreadsheet-style error strings can never be stored.
 */
const NUM = /^\d+(\.\d+)?$/;
const INT = /^\d+$/;

export type FieldKind = 'weight' | 'reps' | 'rir' | 'minutes' | 'distance' | 'hr' | 'kcal' | 'protein' | 'bodyweight' | 'count' | 'glassMl' | 'glasses';

const RULES: Record<FieldKind, { int: boolean; min: number; max: number }> = {
  weight: { int: false, min: 0, max: 2000 },
  reps: { int: true, min: 1, max: 200 },
  rir: { int: true, min: 0, max: 3 },
  minutes: { int: false, min: 0.5, max: 600 },
  distance: { int: false, min: 0, max: 200 },
  hr: { int: true, min: 30, max: 240 },
  kcal: { int: false, min: 0, max: 10000 },
  protein: { int: false, min: 0, max: 1000 },
  bodyweight: { int: false, min: 20, max: 1000 },
  count: { int: false, min: 0, max: 10000 },
  glassMl: { int: false, min: 50, max: 3000 },
  glasses: { int: false, min: 0.25, max: 40 }
};

/** The values a field accepts. */
export const fieldRange = (kind: FieldKind) => RULES[kind];

/** Returns null for an empty field, NaN for an invalid one, or the number. */
export function parseField(raw: string, kind: FieldKind): number | null {
  const s = raw.trim();
  if (s === '') return null;
  const r = RULES[kind];
  if (!(r.int ? INT : NUM).test(s)) return NaN;
  const n = Number(s);
  if (!Number.isFinite(n) || n < r.min || n > r.max) return NaN;
  return n;
}

export function isValidNumber(n: unknown, kind: FieldKind): n is number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return false;
  const r = RULES[kind];
  if (r.int && !Number.isInteger(n)) return false;
  return n >= r.min && n <= r.max;
}

/** Coerce an unknown cell/JSON value to a valid number or null. */
export function cleanNumber(v: unknown, kind: FieldKind): number | null {
  if (typeof v === 'number') return isValidNumber(v, kind) ? v : null;
  if (typeof v === 'string') {
    const n = parseField(v, kind);
    return n === null || Number.isNaN(n) ? null : n;
  }
  return null;
}

export function fmtNum(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  if (Number.isInteger(n)) return String(n);
  const s = n.toFixed(digits);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s; // trim zeros after the point only: 30, not 3
}
