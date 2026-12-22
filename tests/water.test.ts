import { describe, expect, it } from 'vitest';
import { DEFAULT_WATER, barGlasses, glassFill, goalGlass, parseWater, tapWater, toGlasses, toOz, waterDay, waterGoal } from '../src/logic/water';
import { applyConfig, defaultSettings } from '../src/logic/config';
import sample from '../data/sample-config.json';
import type { WaterTracker } from '../src/types';
import { bank, seed } from './fixtures';

const base = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);
const w: WaterTracker = { glassMl: 400, barMax: 7, step: 1, goalGlasses: { rest: 4, default: 5, training: 6 } };

describe('water counter', () => {
  it('counts in glasses and stores ml', () => {
    expect(tapWater(0, 1, w)).toBe(400);
    expect(toGlasses(1200, w)).toBe(3);
    expect(tapWater(400, -1, w)).toBe(0);
    expect(tapWater(0, -1, w)).toBe(0);
    expect(tapWater(400, 1, { ...w, step: 0.5 })).toBe(600);
    expect(toOz(400)).toBe(14);
  });
  it('keeps amounts logged with another glass size', () => {
    expect(toGlasses(500, w)).toBe(1.3);
    expect(tapWater(500, 1, w)).toBe(900);
    expect(tapWater(100, -1, w)).toBe(0);
  });
  it('tells rest, training and cardio-only days apart', () => {
    expect(waterDay('rest', [], bank)).toBe('rest');
    expect(waterDay('legs', ['leg_press', 'treadmill'], bank)).toBe('training');
    expect(waterDay('cardio', ['treadmill', 'jog'], bank)).toBe('default');
    expect(waterDay('day_new', [], bank)).toBe('training'); // a split day with no exercises picked yet
    expect(waterDay(null, [], bank)).toBe('default');
  });
  it("uses the day's goal, then the default one, then the ml goal", () => {
    expect([waterGoal(w, 'rest', null), waterGoal(w, 'default', null), waterGoal(w, 'training', null)]).toEqual([4, 5, 6]);
    expect(waterGoal({ ...w, goalGlasses: { rest: null, default: 5, training: null } }, 'training', 9999)).toBe(5);
    expect(waterGoal(DEFAULT_WATER, 'training', 2100)).toBe(7);
    expect(waterGoal(DEFAULT_WATER, 'rest', null)).toBeNull();
  });
  it('adds 300 ml a tap by default', () => {
    expect([1, 2, 3].reduce(ml => tapWater(ml, 1, DEFAULT_WATER), 0)).toBe(900);
  });
  it('fills glasses in order and marks the one that meets the goal', () => {
    expect([0, 1, 2, 3].map(i => glassFill(2.5, i))).toEqual([1, 1, 0.5, 0]);
    expect([goalGlass(6), goalGlass(5.5), goalGlass(null)]).toEqual([5, 5, null]);
  });
  it('makes the bar long enough for the goal', () => {
    expect(barGlasses(w, 6)).toBe(7);
    expect(barGlasses(w, 9.5)).toBe(10);
    expect(barGlasses(w, null)).toBe(7);
  });
});

describe('water config', () => {
  it('imports the sample tracker and turns it on', () => {
    const r = applyConfig(base, sample);
    expect(r.warnings).toEqual([]);
    expect(r.settings.showWater).toBe(true);
    expect(r.settings.water).toEqual({ glassMl: 200, barMax: 15, step: 1, goalGlasses: { rest: 11, default: 12, training: 14 } });
    expect(r.settings.targets.waterGoalMl).toBe(2400);
    expect(base.showWater).toBe(false);
  });
  it('accepts every field of the format, and ounces when ml is missing', () => {
    const r = parseWater({ glassOz: 20, barMax: 5, step: 1, min: 0, goalGlasses: { default: 4 }, dailyGoalMl: 2300, countsShakeWater: false, note: 'x' }, DEFAULT_WATER);
    expect(r).toEqual({ water: { glassMl: 591, barMax: 5, step: 1, goalGlasses: { rest: null, default: 4, training: null } }, dailyGoalMl: 2300, warnings: [] });
  });
  it('uses dailyGoalMl only when targets has no water goal', () => {
    expect(applyConfig(base, { waterTracker: { dailyGoalMl: 2300 } }).settings.targets.waterGoalMl).toBe(2300);
    expect(applyConfig(base, { targets: { waterGoalMl: 1900 }, waterTracker: { dailyGoalMl: 2300 } }).settings.targets.waterGoalMl).toBe(1900);
  });
  it('keeps the current value for anything unusable, and says so', () => {
    const r = parseWater({ glassMl: 0, barMax: 6.5, step: -1, goalGlasses: { rest: 'lots', training: 6 } }, w);
    expect(r.water).toEqual({ ...w, goalGlasses: { rest: null, default: null, training: 6 } });
    expect(r.warnings).toEqual(['glassMl', 'barMax', 'step', 'goalGlasses.rest'].map(k => `Ignored "waterTracker.${k}": not a usable number.`));
    expect(parseWater({ countsShakeWater: true }, w).warnings).toHaveLength(1);
    expect(DEFAULT_WATER.goalGlasses).toEqual({ rest: null, default: null, training: null });
  });
  it('treats keys starting with "_" as notes', () => {
    expect(applyConfig(base, { _version: '1', _changelog: 'x', waterTrackr: {} }).warnings).toEqual(['Ignored unknown field "waterTrackr".']);
  });
});
