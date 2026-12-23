import type { CycleState, Session } from '../types';
import { addDays } from './dates';
import { hasStarted } from './sets';
import { REST } from './splits';

export function currentDayType(cycle: string[], state: CycleState, date: string): string {
  if (state.override && state.override.date === date) return state.override.dayType;
  return cycle[((state.index % cycle.length) + cycle.length) % cycle.length];
}

/**
 * Advance after completing `doneDayType`. If it was the scheduled day, step by one.
 * If the user did a different day instead, jump to just after the next occurrence
 * of that day type in the cycle (so the rotation stays in order).
 */
export function advance(cycle: string[], state: CycleState, doneDayType: string): CycleState {
  const n = cycle.length;
  const idx = ((state.index % n) + n) % n;
  if (cycle[idx] === doneDayType) return { index: (idx + 1) % n };
  for (let k = 0; k < n; k++) {
    const j = (idx + k) % n;
    if (cycle[j] === doneDayType) return { index: (j + 1) % n };
  }
  return { index: (idx + 1) % n };
}

/**
 * Skip today: the cycle moves on exactly as if today's day had been finished, but nothing is
 * logged. Today then shows the next day. Clears any "doing a different day" choice. Skipping a rest
 * day that was picked instead of a workout goes back to that workout.
 */
export function skipDay(cycle: string[], state: CycleState, date: string): CycleState {
  const type = currentDayType(cycle, state, date), scheduled = currentDayType(cycle, { index: state.index }, date);
  if (type === REST && scheduled !== REST) return { index: state.index };
  return advance(cycle, state, type);
}

/**
 * Finish a day's workout. The cycle moves on once: not again when it already moved past that date,
 * as after finishing, reopening and finishing again, or training on a day that was taken off.
 */
export function finishDay(cycle: string[], state: CycleState, date: string, dayType: string): CycleState {
  if (state.since && state.since > date) return state;
  return { ...advance(cycle, state, dayType), since: addDays(date, 1) };
}

/**
 * Workouts left unfinished when their day ended: saved as finished if anything was filled in, which
 * moves the cycle on. A workout day with nothing filled in stays next in line. Workouts from before
 * the current cycle position are left alone.
 */
export function closeWorkouts(cycle: string[], state: CycleState, sessions: Session[], today: string): { state: CycleState; finished: Session[] } {
  const from = state.since ? addDays(state.since, -1) : today;
  const open = sessions.filter(s => !s.completed && s.date < today && s.date >= from && hasStarted(s)).sort((a, b) => (a.date < b.date ? -1 : 1));
  return {
    state: open.reduce((c, s) => finishDay(cycle, c, s.date, s.dayType), state),
    finished: open.map(s => ({ ...s, completed: true }))
  };
}

/**
 * Rest days have nothing to finish, so the cycle moves past them once the day is over, one date per
 * rest day. Returns the dates that were rest, including a rest day picked instead of a workout, which
 * leaves that workout next in line. The same state comes back when nothing changed.
 */
export function passRest(cycle: string[], state: CycleState, today: string): { state: CycleState; rested: string[] } {
  const rested = new Set<string>();
  let s = state;
  if (s.override && s.override.date < today) {
    if (s.override.dayType === REST) rested.add(s.override.date);
    s = { index: s.index, since: s.since };
  }
  const n = cycle.length;
  for (let k = 0; k < n && s.since && s.since < today; k++) { // at most once around
    const i = ((s.index % n) + n) % n;
    if (cycle[i] !== REST) break;
    rested.add(s.since);
    s = { ...s, index: (i + 1) % n, since: addDays(s.since, 1) };
  }
  return { state: s, rested: [...rested] };
}
