import { describe, expect, it } from 'vitest';
import { PRESETS, REST, cleanSplit, defaultSplit, editRotation, newDayId, presetSplit, shortLabel, splitDays } from '../src/logic/splits';
import { advance, currentDayType, skipDay } from '../src/logic/cycle';
import { bank, seed } from './fixtures';

describe('split', () => {
  it('defaults to the bundled rotation', () => {
    const s = defaultSplit(seed);
    expect(s.days).toEqual(seed.cycle);
    expect(splitDays(s)).toEqual(['chest_back', 'legs', 'arms_shoulders', 'cardio', 'rest']);
  });
  it('reads a stored split, dropping unknown days', () => {
    const ids = new Set(['push', 'pull']);
    expect(cleanSplit({ name: ' PPL ', days: ['push', 'ghost', 'pull', REST] }, ids)).toEqual({ name: 'PPL', days: ['push', 'pull', REST] });
    expect(cleanSplit({ name: 'x', days: [REST, 'ghost'] }, ids)).toBeNull();
    expect(cleanSplit(undefined, ids)).toBeNull();
    expect(cleanSplit({ days: ['push'] }, ids)?.name).toBe('My split');
  });
  it('makes short labels for the rotation strip', () => {
    expect(shortLabel('Chest / Back')).toBe('C/B');
    expect(shortLabel('Legs / Abs')).toBe('L/A');
    expect(shortLabel('Cardio (light-medium)')).toBe('Cardio');
    expect(shortLabel('Push')).toBe('Push');
    expect(shortLabel('Full body A')).toBe('FBA');
    expect(shortLabel('Shoulders')).toBe('Shoul');
    expect(shortLabel('Back & Biceps')).toBe('B/B');
  });
  it('gives new days unique ids that never clash with rest or seed days', () => {
    const taken = new Set(['day_push']);
    expect(newDayId(taken, 'Push')).toBe('day_push_2');
    expect(newDayId(taken, 'Upper body!')).toBe('day_upper_body');
    expect(newDayId(taken, '!!!')).toBe('day_x');
    expect(newDayId(new Set(seed.cycle), 'legs')).toBe('day_legs');
  });
  it('keeps today on the same day through edits', () => {
    const days = ['a', 'b', 'c', REST];
    expect(editRotation(days, 2, { op: 'add', day: 'b' })).toEqual({ days: ['a', 'b', 'c', REST, 'b'], index: 2 });
    expect(editRotation(days, 2, { op: 'remove', at: 0 })).toEqual({ days: ['b', 'c', REST], index: 1 });
    expect(editRotation(days, 2, { op: 'remove', at: 3 })).toEqual({ days: ['a', 'b', 'c'], index: 2 });
    expect(editRotation(days, 3, { op: 'remove', at: 3 })).toEqual({ days: ['a', 'b', 'c'], index: 0 });
    expect(editRotation(['a'], 0, { op: 'remove', at: 0 })).toEqual({ days: ['a'], index: 0 });
    expect(editRotation(days, 2, { op: 'move', from: 2, to: 0 })).toEqual({ days: ['c', 'a', 'b', REST], index: 0 });
    expect(editRotation(days, 2, { op: 'move', from: 0, to: 3 })).toEqual({ days: ['b', 'c', REST, 'a'], index: 1 });
    expect(editRotation(days, 1, { op: 'move', from: 3, to: 0 })).toEqual({ days: [REST, 'a', 'b', 'c'], index: 2 });
  });
  it('builds presets only from exercises in the bank', () => {
    const known = new Set(bank.keys());
    for (const p of PRESETS) {
      for (const d of p.days) for (const id of [...d.main, ...d.extras]) expect(known.has(id), `${p.id} ${id}`).toBe(true);
      const r = presetSplit(p, known);
      expect(r.split.days.length).toBe(p.order.length);
      for (const d of r.split.days) expect(d === REST || r.templates.some(t => t.id === d)).toBe(true);
      for (const t of r.templates) expect(t.main.length <= 8 && t.extras.length <= 4).toBe(true);
    }
  });
  it('runs a custom rotation, repeats included', () => {
    const { split } = presetSplit(PRESETS[0], new Set(bank.keys()));
    expect(currentDayType(split.days, { index: 3 }, '2026-01-01')).toBe('preset_ppl_push');
    expect(advance(split.days, { index: 6 }, REST)).toEqual({ index: 0 });
  });

  it('skipping a day moves the cycle on without anything logged, like finishing it', () => {
    const days = ['push', 'pull', 'legs', REST];
    expect(skipDay(days, { index: 0 }, '2026-02-01')).toEqual({ index: 1 });
    expect(skipDay(days, { index: 3 }, '2026-02-01')).toEqual({ index: 0 });
    // doing a different day today: skipping it moves on as finishing it would, and drops the choice
    const picked = { index: 0, override: { date: '2026-02-01', dayType: 'legs' } };
    expect(skipDay(days, picked, '2026-02-01')).toEqual({ index: 3 });
    // an old choice from another date doesn't count
    expect(skipDay(days, { index: 1, override: { date: '2026-01-31', dayType: 'legs' } }, '2026-02-01')).toEqual({ index: 2 });
  });
});
