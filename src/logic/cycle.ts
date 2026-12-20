import type { CycleState } from '../types';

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
 * logged. Today then shows the next day. Clears any "doing a different day" choice.
 */
export function skipDay(cycle: string[], state: CycleState, date: string): CycleState {
  return advance(cycle, state, currentDayType(cycle, state, date));
}
