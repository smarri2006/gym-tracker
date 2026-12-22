import { describe, expect, it } from 'vitest';
import { gapAlerts, neverLogged, regionStatus, scoreRegions, suggestFor } from '../src/logic/scoring';
import { bank, seed, session, set } from './fixtures';

describe('scoreRegions', () => {
  // Hand calculation for the sample below (window 2026-01-03..2026-01-10):
  //  converging_chest_press: 3 working sets -> chest_mid 3, chest_upper 1.5, delt_front 1.5, tri_lat 1.5, tri_med 1.5
  //  pec_dec: 2 working sets (third not done) -> chest_mid 2, chest_upper 1, delt_front 1
  //  seated_row (01-10): 2 valid sets (one has null reps) -> rhomboids 2, traps_mid 2, lats 1, delt_rear 1, bi_s 1, bi_l 1
  //  lat_pulldown on 01-02 is outside the window.
  const sessions = [
    session('2026-01-02', [['lat_pulldown', [set(50, 10), set(50, 10)]]]),
    session('2026-01-03', [
      ['converging_chest_press', [set(40, 8), set(40, 8), set(40, 7)]],
      ['pec_dec', [set(30, 10), set(30, 10), set(30, 10, false)]]
    ]),
    session('2026-01-10', [['seated_row', [set(45, 10), set(45, null), set(45, 9)]]])
  ];
  const s = scoreRegions(sessions, bank, '2026-01-10', 8);

  it('matches hand calculation', () => {
    expect(s.chest_mid.score).toBe(5);
    expect(s.chest_upper.score).toBe(2.5);
    expect(s.delt_front.score).toBe(2.5);
    expect(s.triceps_lateral.score).toBe(1.5);
    expect(s.rhomboids.score).toBe(2);
    expect(s.traps_mid.score).toBe(2);
    expect(s.lats.score).toBe(1);
    expect(s.biceps_long.score).toBe(1);
    expect(s.quads).toBeUndefined();
  });
  it('excludes warmups and sessions outside the window', () => {
    expect(s.lats.contributions.map(c => c.date)).toEqual(['2026-01-10']);
  });
  it('lists contributions per exercise', () => {
    expect(s.chest_mid.contributions).toHaveLength(2);
    expect(s.chest_mid.contributions[0]).toMatchObject({ exerciseId: 'converging_chest_press', sets: 3, weight: 1, score: 3 });
  });
  it('requires weight for weight_reps but not bodyweight_reps', () => {
    const r = scoreRegions([session('2026-01-10', [['leg_press', [set(null, 10)]], ['push_up', [set(null, 15)]]])], bank, '2026-01-10', 8);
    expect(r.quads).toBeUndefined();
    expect(r.chest_mid.score).toBe(1);
  });
});

describe('regionStatus', () => {
  it('classifies', () => {
    expect(regionStatus(3, [6, 16], false)).toBe('under');
    expect(regionStatus(6, [6, 16], false)).toBe('in');
    expect(regionStatus(17, [6, 16], false)).toBe('over');
    expect(regionStatus(0, [0, 8], true)).toBe('neutral');
    expect(regionStatus(2, [0, 8], true)).toBe('in');
  });
});

describe('gap alerts', () => {
  it('flags under-range regions and suggests a primary exercise', () => {
    const alerts = gapAlerts(seed.regions, {}, seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions, [...bank.values()], ['face_pull']);
    const rear = alerts.find(a => a.regionId === 'delt_rear');
    expect(rear?.suggestion?.id).toBe('face_pull');
    expect(alerts.find(a => a.regionId === 'chest_lower')).toBeUndefined();
  });
  it('suggestFor only returns primaries', () => {
    expect(suggestFor('soleus', [...bank.values()])?.id).toBe('seated_calf_raise');
  });
  it('suggests the version of an exercise the user already does', () => {
    const all = [...bank.values()];
    expect(suggestFor('delt_side', all, [], new Set(['lateral_raise_machine']))?.id).toBe('lateral_raise_machine');
    expect(suggestFor('delt_side', all, ['lateral_raise'], new Set(['lateral_raise_machine']))?.id).toBe('lateral_raise');
    const fav = all.map(e => (e.id === 'cable_lateral_raise' ? { ...e, favorite: true } : e));
    expect(suggestFor('delt_side', fav, [], new Set(['lateral_raise_machine']))?.id).toBe('cable_lateral_raise');
  });
  it('neverLogged lists programmed exercises without working sets', () => {
    const s = [session('2026-01-03', [['pec_dec', [set(30, 10)]], ['lat_pulldown', [set(30, 10, false)]]])];
    expect(neverLogged(['pec_dec', 'lat_pulldown', 'seated_row'], s, bank)).toEqual(['lat_pulldown', 'seated_row']);
  });
});
