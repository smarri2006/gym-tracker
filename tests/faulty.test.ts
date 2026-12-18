import { describe, expect, it } from 'vitest';
import type { FaultReason, SetRow } from '../src/types';
import { cleanSets, entryVolume, isFaultReason, topSet, workingSets } from '../src/logic/sets';
import { entryRecords, priorSets } from '../src/logic/records';
import { suggestBump } from '../src/logic/safety';
import { scoreRegions } from '../src/logic/scoring';
import { ALARM_RATE, ALARM_SECONDS, alarmTrackWav } from '../src/logic/alarmTrack';
import { bank, session, set } from './fixtures';

const bad = (weight: number, reps: number, fault: FaultReason = 'heavy'): SetRow => ({ ...set(weight, reps), fault });
const ext = bank.get('leg_extension')!;

describe('faulty sets', () => {
  it('still count as done work, but not as clean sets', () => {
    const e = session('2026-01-05', [['leg_extension', [set(100, 10), bad(120, 6)]]]).entries[0];
    expect(workingSets(e, ext)).toHaveLength(2);
    expect(cleanSets(e, ext)).toHaveLength(1);
    expect(entryVolume(e, ext)).toBe(1000 + 720);
    const scores = scoreRegions([session('2026-01-05', [['leg_extension', [set(100, 10), bad(120, 6)]]])], bank, '2026-01-05', 8);
    const quad = Object.keys(ext.muscles).find(r => ext.muscles[r] >= 1)!;
    expect(scores[quad].contributions[0].sets).toBe(2);
  });
  it('are never the top set', () => {
    const e = session('2026-01-05', [['leg_extension', [set(100, 10), bad(120, 6)]]]).entries[0];
    expect(topSet(e, ext)?.weight).toBe(100);
    expect(topSet(session('2026-01-05', [['leg_extension', [bad(120, 6)]]]).entries[0], ext)).toBeNull();
  });
  it('are not records and do not raise the bar for later ones', () => {
    const past = [session('2026-01-01', [['leg_extension', [set(100, 10), bad(130, 4)]]])];
    const now = session('2026-01-05', [['leg_extension', [bad(110, 5), set(105, 8)]]]);
    const prior = priorSets([...past, now], now.entries[0], now, ext, () => true);
    expect(prior.map(s => s.weight)).toEqual([100]);
    expect(entryRecords(now.entries[0], ext, prior)).toEqual([null, { kind: 'weight', previous: 100 }]);
  });
  it('block the weight-bump suggestion', () => {
    const on = { enabled: true, repCap: 8, flagRirZero: true, breathingReminder: true, suggestWeightBumpWhenAllSetsHitCap: true };
    expect(suggestBump([set(20, 8), set(20, 8)], ext, on)).toBe(true);
    expect(suggestBump([set(20, 8), bad(20, 8, 'form')], ext, on)).toBe(false);
  });
  it('only accept known reasons', () => {
    expect(isFaultReason('partial')).toBe(true);
    expect(isFaultReason('nope')).toBe(false);
    expect(isFaultReason(undefined)).toBe(false);
  });
});

describe('rest alarm track', () => {
  it('is a valid 8-bit mono WAV: silence for the rest, then beeps', () => {
    const wav = alarmTrackWav(2);
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(v.getUint32(24, true)).toBe(ALARM_RATE);
    const n = v.getUint32(40, true);
    expect(n).toBe(Math.round(2 * ALARM_RATE) + Math.round(ALARM_SECONDS * ALARM_RATE));
    expect(wav.length).toBe(44 + n);
    const silent = wav.slice(44, 44 + 2 * ALARM_RATE);
    expect(silent.every(b => b === 128)).toBe(true);
    const ring = wav.slice(44 + 2 * ALARM_RATE);
    expect(Math.max(...ring) - Math.min(...ring)).toBeGreaterThan(150);
  });
  it('caps very long rests and treats negatives as zero', () => {
    expect(alarmTrackWav(-5).length).toBe(44 + Math.round(ALARM_SECONDS * ALARM_RATE));
    expect(alarmTrackWav(10_000).length).toBe(alarmTrackWav(30 * 60).length);
  });
});
