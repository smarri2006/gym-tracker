import { describe, expect, it } from 'vitest';
import { cleanGymName, renameInSettings, renameIssue } from '../src/logic/gyms';
import { session } from './fixtures';

describe('renaming a gym', () => {
  const sessions = [session('2026-01-01', [], 'Gym A'), session('2026-01-02', [], 'Old Place')];
  it('cleans up the name', () => {
    expect(cleanGymName('  City   Gym ')).toBe('City Gym');
    expect(cleanGymName('   ')).toBe('');
    expect(cleanGymName('x'.repeat(60))).toHaveLength(40);
  });
  it('stops empty and taken names, and flags ones with other workouts', () => {
    const issue = (to: string) => renameIssue('Gym A', to, ['Gym A', 'Gym B'], sessions);
    expect(issue('')).toBe('empty');
    expect(issue('gym b')).toBe('taken');
    expect(issue('old place')).toBe('logged');
    expect(issue('City Gym')).toBeNull();
    expect(issue('GYM A')).toBeNull(); // only the letter case changes
    expect(issue('Gym A')).toBeNull();
  });
  it('renames it in the list, the active gym and the import rules', () => {
    const s = {
      gymProfiles: ['Gym A', 'Gym B'], activeProfile: 'Gym A',
      importRules: { skipUndatedRows: true, profileByDate: [{ until: '2025-01-31', profile: 'Gym A' }, { from: '2025-02-01', profile: 'Gym B' }] }
    };
    const out = renameInSettings(s, 'Gym A', 'City Gym');
    expect(out).toEqual({
      gymProfiles: ['City Gym', 'Gym B'], activeProfile: 'City Gym',
      importRules: { skipUndatedRows: true, profileByDate: [{ until: '2025-01-31', profile: 'City Gym' }, { from: '2025-02-01', profile: 'Gym B' }] }
    });
    expect(s.gymProfiles).toEqual(['Gym A', 'Gym B']);
    expect(renameInSettings(s, 'Gym B', 'C').activeProfile).toBe('Gym A');
  });
});
