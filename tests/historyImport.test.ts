import { describe, expect, it } from 'vitest';
import { EXAMPLE_HISTORY, historyPrompt, planHistory, type PlanContext } from '../src/logic/historyImport';
import { extractConfigJson } from '../src/logic/setupPrompt';
import { mergeTemplates } from '../src/logic/seedMerge';
import { defaultSplit } from '../src/logic/splits';
import { bank, seed, session, set } from './fixtures';

const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  bank: [...bank.values()], templates: mergeTemplates(seed, []), split: defaultSplit(seed), sessions: [], bodyweight: [],
  regionIds: new Set(seed.regions.map(r => r.id)), unit: 'kg', gyms: ['Gym A'], activeProfile: 'Gym A', rules: [],
  today: '2026-06-01', ...over
});
const workouts = (...w: unknown[]) => ({ unit: 'kg', workouts: w });

describe('history prompt', () => {
  const p = historyPrompt({
    bank: [...bank.values()], regionIds: seed.regions.map(r => r.id), unit: 'kg', distanceUnit: 'km',
    gyms: ['Gym A'], split: { name: 'Arnold split', days: ['Chest / Back', 'Rest'] }
  });
  it('carries the format, the exercise list, the muscles and the current split', () => {
    expect(p).toContain('"barbell_bench_press"');
    expect(p).toContain('lat_pulldown: Lat Pulldown (Cable) (can be one side)');
    expect(p).toContain('treadmill: Treadmill (cardio)');
    expect(p).toContain(seed.regions[0].id);
    expect(p).toContain('Arnold split: Chest / Back, Rest');
    expect(p).toContain('Weights in kg');
    expect(p).toContain('Paste workouts');
  });
  it('round-trips: the example in the prompt extracts and plans cleanly', () => {
    const raw = extractConfigJson(p, 'workout data');
    expect(raw).toEqual(EXAMPLE_HISTORY);
  });
});

describe('planHistory', () => {
  it('plans the example with no warnings', () => {
    const plan = planHistory(EXAMPLE_HISTORY, ctx());
    expect(plan.warnings).toEqual([]);
    expect(plan.stats).toMatchObject({ workouts: 2, entries: 5, sets: 9, duplicates: 0, from: '2026-01-12', to: '2026-01-13' });
    expect(plan.exercises.map(e => [e.id, e.name, e.muscles])).toEqual([['custom_landmine_press', 'Landmine Press', { delt_front: 1, chest_upper: 0.5, triceps_lateral: 0.5 }]]);
    expect(plan.exercises[0]).toMatchObject({ equipment: 'barbell', tracking: 'weight_reps', custom: true });
    expect(plan.bodyweight).toEqual([{ date: '2026-01-12', weight: 80.5 }]);

    const [push, pull] = plan.sessions;
    const bench = push.entries[0];
    expect(bench).toMatchObject({ exerciseId: 'barbell_bench_press', warmup: { weight: 40, reps: 10 } });
    expect(bench.sets.map(s => [s.weight, s.reps, s.rir, s.done])).toEqual([[60, 8, 2, true], [60, 8, 1, true], [60, 6, 0, true]]);
    expect(push.entries[1].sets[1]).toMatchObject({ weight: 12.5, reps: 7, fault: 'heavy' });
    expect(push.entries[2].exerciseId).toBe('custom_landmine_press');
    const row = pull.entries[0];
    expect(row.side).toBe('single');
    expect(row.sets[1]).toMatchObject({ weight: 24, reps: 8, split: { l: 10, r: 8 } });
    expect(pull.entries[1]).toMatchObject({ exerciseId: 'treadmill', sets: [], cardio: { minutes: 20, distance: 3, done: true } });
    expect(push).toMatchObject({ completed: true, source: 'import', profile: 'Gym A' });

    // the split: three new days, filed under by name, rotation picks up after the latest workout
    expect(plan.split?.name).toBe('Push / Pull / Legs');
    expect(plan.splitTemplates.map(t => [t.name, t.main])).toEqual([
      ['Push', ['barbell_bench_press', 'lateral_raise', 'custom_landmine_press']],
      ['Pull', ['single_arm_dumbbell_row', 'lat_pulldown']],
      ['Legs', ['leg_press', 'seated_leg_curl']]
    ]);
    const ids = plan.splitTemplates.map(t => t.id);
    expect(plan.split?.days).toEqual([...ids, 'rest']);
    expect([push.dayType, pull.dayType]).toEqual(ids.slice(0, 2));
    expect(plan.split!.days[plan.splitIndex]).toBe(ids[2]);
    expect(plan.templates).toEqual([]);
  });

  it('adds nothing when the same data is pasted again', () => {
    const first = planHistory(EXAMPLE_HISTORY, ctx());
    const again = planHistory(EXAMPLE_HISTORY, ctx({
      bank: [...bank.values(), ...first.exercises], templates: [...mergeTemplates(seed, []), ...first.splitTemplates],
      split: first.split!, sessions: first.sessions, bodyweight: first.bodyweight
    }));
    expect(again.stats).toMatchObject({ workouts: 0, entries: 0, duplicates: 5, bodyweightLogged: 1 });
    expect(again.bodyweight).toEqual([]);
    expect(again.exercises).toEqual([]);
    expect(again.splitTemplates).toEqual([]);
    expect(again.splitIsCurrent).toBe(true);
    expect(again.split).toBeNull();
  });

  it('files workouts under the current split when the file split is not used', () => {
    const plan = planHistory({
      ...workouts(
        { date: '2026-02-01', day: 'Legs / Abs', exercises: [{ id: 'leg_press', sets: [[100, 10]] }] },
        { date: '2026-02-02', exercises: [{ id: 'leg_extension', sets: [[40, 12]] }, { id: 'seated_leg_curl', sets: [[35, 12]] }] },
        { date: '2026-02-03', day: 'Push', exercises: [{ id: 'barbell_bench_press', sets: [[60, 8]] }, { id: 'lateral_raise', sets: [[10, 12]] }] }
      ),
      split: EXAMPLE_HISTORY.split
    }, ctx(), false);
    expect(plan.split).toBeNull();
    expect(plan.splitTemplates).toEqual([]);
    expect(plan.sessions.map(s => s.dayType).slice(0, 2)).toEqual(['legs', 'legs']);
    // a day the split doesn't have gets its own template, with that workout's exercises
    expect(plan.templates).toEqual([{ id: 'day_push', name: 'Push', main: ['barbell_bench_press', 'lateral_raise'], extras: [] }]);
    expect(plan.sessions[2].dayType).toBe('day_push');
  });

  it('converts units', () => {
    const plan = planHistory({ unit: 'lb', workouts: [{ date: '2026-02-01', exercises: [{ id: 'leg_press', warmup: [100, 10], sets: [[220, 10]] }] }], bodyweight: [{ date: '2026-02-01', weight: 176 }] }, ctx());
    expect(plan.warnings).toContain('Weights converted from lb to kg.');
    expect(plan.sessions[0].entries[0].sets[0].weight).toBe(99.8);
    expect(plan.sessions[0].entries[0].warmup?.weight).toBe(45.4);
    expect(plan.bodyweight[0].weight).toBe(79.8);
  });

  it('skips bad dates, future workouts and impossible sets', () => {
    const plan = planHistory(workouts(
      { date: '2026-13-01', exercises: [{ id: 'leg_press', sets: [[100, 10]] }] },
      { date: '2027-01-01', exercises: [{ id: 'leg_press', sets: [[100, 10]] }] },
      { date: '2026-02-01', exercises: [{ id: 'leg_press', sets: [[100, 10], ['abc', 5], [100, -3], 'x'] }] }
    ), ctx());
    expect(plan.stats).toMatchObject({ workouts: 1, sets: 1 });
    expect(plan.warnings).toEqual([
      'Skipped a workout without a valid "YYYY-MM-DD" date.',
      'Skipped 2027-01-01: it is in the future.',
      'Left out 3 set(s) with missing or impossible numbers.'
    ]);
  });

  it('reads faulty flags, bodyweight sets, names and repeated exercises', () => {
    const plan = planHistory(workouts({
      date: '2026-02-01',
      exercises: [
        { id: 'push_up', sets: [[null, 15], { weight: null, reps: 12, faulty: true }] },
        { name: 'lat pulldown', sets: [[50, 10]] },
        { name: 'Lat Pulldown', sets: [[50, 9]] },
        { id: 'not_a_thing' }
      ]
    }), ctx());
    const [pu, lat] = plan.sessions[0].entries;
    expect(pu.sets.map(s => [s.weight, s.reps, s.fault])).toEqual([[null, 15, undefined], [null, 12, 'other']]);
    expect(lat.exerciseId).toBe('lat_pulldown');
    expect(lat.sets.map(s => s.reps)).toEqual([10, 9]);
    expect(plan.sessions[0].entries).toHaveLength(2);
    expect(plan.warnings).toContain('Skipped exercise "not_a_thing": it is not in the app\'s list and has no name.');
  });

  it('adds to a day already logged, and keeps its day', () => {
    const existing = session('2026-02-01', [['lat_pulldown', [set(50, 10)]]]);
    const plan = planHistory(workouts({ date: '2026-02-01', day: 'Legs / Abs', exercises: [{ id: 'lat_pulldown', sets: [[50, 10]] }, { id: 'seated_row', sets: [[40, 10]] }] }), ctx({ sessions: [existing] }));
    expect(plan.stats).toMatchObject({ workouts: 1, entries: 1, duplicates: 1 });
    const s = plan.sessions[0];
    expect(s.dayType).toBe('chest_back');
    expect(s.entries.map(e => e.exerciseId)).toEqual(['lat_pulldown', 'seated_row']);
    expect(existing.entries).toHaveLength(1); // the input is not changed
  });

  it('picks up new gyms, and labels the rest by date rule or the active gym', () => {
    const plan = planHistory(workouts(
      { date: '2026-02-01', gym: 'Home', exercises: [{ id: 'leg_press', sets: [[100, 10]] }] },
      { date: '2026-02-02', gym: 'Gym A', exercises: [{ id: 'leg_press', sets: [[100, 10]] }] },
      { date: '2026-02-03', exercises: [{ id: 'leg_press', sets: [[100, 10]] }] },
      { date: '2026-03-01', exercises: [{ id: 'leg_press', sets: [[100, 10]] }] }
    ), ctx({ rules: [{ from: '2026-03-01', profile: 'Gym B' }] }));
    expect(plan.gyms).toEqual(['Home']);
    expect(plan.sessions.map(s => s.profile)).toEqual(['Home', 'Gym A', 'Gym A', 'Gym B']);
  });

  it('warns about split days and order it cannot use', () => {
    const plan = planHistory({
      split: { name: 'Upper / Lower', days: [{ name: 'Upper', exercises: ['barbell_bench_press', 'Mystery Move'] }, { name: 'Lower', exercises: ['leg_press'] }], order: ['Upper', 'Lower', 'Arms', 'Rest day'] }
    }, ctx());
    expect(plan.warnings).toEqual([
      'Left "Mystery Move" out of Upper: it is not an exercise in the app or in the workouts.',
      'Left "Arms" out of the split order: it is not one of the split\'s days.'
    ]);
    expect(plan.split?.days).toEqual(['day_upper', 'day_lower', 'rest']);
    expect(plan.sessions).toEqual([]);
  });

  it('uses the listed days as the rotation when there is no order', () => {
    const plan = planHistory({ split: { days: [{ name: 'A', exercises: ['leg_press'] }, { name: 'B', exercises: ['lat_pulldown'] }] } }, ctx());
    expect(plan.split).toEqual({ name: 'Imported split', days: ['day_a', 'day_b'] });
  });

  it('rejects anything but an object', () => {
    expect(() => planHistory([], ctx())).toThrow('JSON object');
  });
});
