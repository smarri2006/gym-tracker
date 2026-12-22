import { describe, expect, it } from 'vitest';
import { ALIASES, resolveName } from '../src/logic/xlsxImport';
import { mergeExercises } from '../src/logic/seedMerge';
import { bank, seed } from './fixtures';

const all = [...bank.values()];
/** Names these exercises had before versions were added. Old files, notes and habits still use them. */
const OLD_NAMES: Record<string, string> = {
  'Lateral Raise': 'lateral_raise', 'Cable Lateral Raise': 'cable_lateral_raise', 'Rear Delt Fly': 'rear_delt_fly', 'Front Raise': 'front_raise',
  Shrug: 'shrug', 'Lat Pulldown': 'lat_pulldown', 'Seated Row': 'seated_row', 'Chest-Supported Row': 'chest_supported_row',
  'Dumbbell Preacher Curl': 'preacher_curl', 'Hammer Curl': 'hammer_curl', 'Overhead Triceps Extension': 'overhead_triceps_extension',
  'Skull Crusher': 'skull_crusher', 'Wrist Curl': 'wrist_curl', 'Romanian Deadlift': 'romanian_deadlift', 'Hip Thrust': 'hip_thrust',
  'Hip Abduction': 'hip_abduction', 'Standing Calf Raise': 'standing_calf_raise', 'Cable Glute Kickback': 'cable_glute_kickback',
  'Reverse Curl': 'reverse_curl', 'Reverse Wrist Curl': 'reverse_wrist_curl'
};

describe('exercise bank', () => {
  it('has unique ids and names, and only known muscles', () => {
    const regions = new Set(seed.regions.map(r => r.id));
    expect(new Set(seed.exercises.map(e => e.id)).size).toBe(seed.exercises.length);
    expect(new Set(seed.exercises.map(e => e.name)).size).toBe(seed.exercises.length);
    for (const e of seed.exercises) {
      expect(e.tip, e.id).not.toBe('');
      for (const [m, w] of Object.entries(e.muscles)) expect(regions.has(m) && (w === 1 || w === 0.5), `${e.id} ${m}`).toBe(true);
    }
    for (const id of Object.values(ALIASES)) expect(bank.has(id), id).toBe(true);
    for (const d of Object.values(seed.dayTypes)) for (const id of [...d.main, ...d.extras]) expect(bank.has(id), id).toBe(true);
  });
  it('still finds exercises by their old names', () => {
    for (const [name, id] of Object.entries(OLD_NAMES)) expect(resolveName(name, all).id, name).toBe(id);
    expect(resolveName('Lateral Raises', all).id).toBe('lateral_raise');
  });
  it('tells versions apart in any word order', () => {
    expect(resolveName('Machine Lateral Raises', all).id).toBe('lateral_raise_machine');
    expect(resolveName('Lateral Raise (Machine)', all).id).toBe('lateral_raise_machine');
    expect(resolveName('Dumbbell Lateral Raise', all).id).toBe('lateral_raise');
    expect(resolveName('Barbell Hip Thrust', all).id).toBe('hip_thrust_barbell');
    expect(resolveName('EZ-Bar Preacher Curl', all).id).toBe('preacher_curl_ez_bar');
    expect(resolveName('EZ Bar Shrugs', all).id).toBe('shrug_ez_bar');
    expect(resolveName('EZ-Bar Upright Rows', all).id).toBe('upright_row_ez_bar');
    expect(resolveName('Pull Ups', all).id).toBe('pull_up');
  });
  it('adds versions to an existing bank and keeps edits, favorites and custom exercises', () => {
    const stored = [
      { ...bank.get('lateral_raise')!, name: 'Lateral Raise', favorite: true },
      { ...bank.get('shrug')!, name: 'My shrug', userEdited: true },
      { ...bank.get('lateral_raise')!, id: 'custom_mlr', name: 'Machine Lateral Raise', custom: true, userEdited: true }
    ];
    const out = new Map(mergeExercises(seed, stored).map(e => [e.id, e]));
    expect(out.get('lateral_raise')).toMatchObject({ name: 'Lateral Raise (Dumbbell)', favorite: true });
    expect(out.get('lateral_raise_machine')?.name).toBe('Lateral Raise (Machine)');
    expect(out.get('shrug')?.name).toBe('My shrug');
    expect(out.get('custom_mlr')?.name).toBe('Machine Lateral Raise');
    expect(resolveName('Machine Lateral Raise', [...out.values()]).id).toBe('custom_mlr');
  });
});
