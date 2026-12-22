/** Renaming a gym profile. Workouts store the gym's name, so they have to follow or its history would split in two. Pure. */
import type { Session, Settings } from '../types';

export const GYM_NAME_MAX = 40;
export const cleanGymName = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, GYM_NAME_MAX).trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type GymSettings = Pick<Settings, 'gymProfiles' | 'activeProfile' | 'importRules'>;

/**
 * What stands in the way of renaming `from` to `to` (already cleaned): `empty`, `taken` by another gym in the
 * list, or `logged`: a removed gym's workouts still carry that name, so the two histories would combine.
 */
export function renameIssue(from: string, to: string, gyms: string[], sessions: Session[]): 'empty' | 'taken' | 'logged' | null {
  if (!to) return 'empty';
  if (gyms.some(g => g !== from && same(g, to))) return 'taken';
  return sessions.some(s => s.profile !== from && same(s.profile, to)) ? 'logged' : null;
}

/** The settings with the gym renamed everywhere they mention it. */
export function renameInSettings(s: GymSettings, from: string, to: string): GymSettings {
  const swap = (g: string) => (g === from ? to : g);
  return {
    gymProfiles: s.gymProfiles.map(swap), activeProfile: swap(s.activeProfile),
    importRules: { ...s.importRules, profileByDate: s.importRules.profileByDate.map(r => ({ ...r, profile: swap(r.profile) })) }
  };
}
