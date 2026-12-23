/** Local-calendar date helpers. All app dates are YYYY-MM-DD in local time. */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
/** The app's day starts at this local hour, so a late session (say 11 pm to 1 am) stays one day. */
export const DAY_STARTS_AT_HOUR = 3;
/** Today's date for the app: before 3 am it is still the previous day. Uses the local clock hour, so it is DST-safe. */
export function today(now: Date = new Date()): string {
  const d = new Date(now);
  if (d.getHours() < DAY_STARTS_AT_HOUR) d.setDate(d.getDate() - 1);
  return toISODate(d);
}
/** Today's calendar date: it changes at local midnight. The diet log uses this one. */
export const calendarDay = (now: Date = new Date()): string => toISODate(now);
export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86400000);
}
export function isISODate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISODate(parseISODate(s)) === s;
}
export function fmtDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
