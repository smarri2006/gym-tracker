export type RegionView = 'front' | 'back' | 'both';
export interface Region { id: string; name: string; view: RegionView; group: string }

export type Tracking = 'weight_reps' | 'bodyweight_reps' | 'assisted_reps' | 'duration_distance';
export type Strain = 'low' | 'moderate' | 'high';

export interface Exercise {
  id: string;
  name: string;
  group: string;
  equipment: string;
  tracking: Tracking;
  strain: Strain;
  muscles: Record<string, number>;
  tip: string;
  custom?: boolean;
  oneOff?: boolean;
  favorite?: boolean;
  userEdited?: boolean;
}

export interface DayTemplate { id: string; name: string; main: string[]; extras: string[] }

export interface Seed {
  meta: { version: number };
  regions: Region[];
  defaultTargets: { windowDays: number; ranges: Record<string, [number, number]>; optionalRegions: string[] };
  exercises: Exercise[];
  dayTypes: Record<string, { name: string; main: string[]; extras: string[] }>;
  cycle: string[];
}

/** Stored values are always numbers or null: raw text never reaches the DB. */
export interface SetRow { weight: number | null; reps: number | null; rir: number | null; done: boolean }
export interface Warmup { weight: number | null; reps: number | null }
export interface CardioLog {
  minutes: number | null;
  distance: number | null;
  avgHr: number | null;
  talk: boolean | null;
  mode?: string;
  done: boolean;
}

export interface Entry {
  uid: string;
  exerciseId: string;
  variant?: string;
  warmup?: Warmup;
  sets: SetRow[];
  cardio?: CardioLog;
  extra?: boolean;
}

export interface Session {
  date: string; // YYYY-MM-DD local, primary key
  dayType: string;
  profile: string;
  completed: boolean;
  entries: Entry[];
  source?: 'app' | 'import';
}

export interface DietItem {
  id: string;
  meal: string;
  label: string;
  kcal: number;
  proteinG: number;
  maxPerSitting?: { amount: number; unit: string };
  flexible?: boolean;
}
export interface Supplement { id: string; label: string; optional?: boolean }

export interface FreeEntry { text: string; kcal: number | null; proteinG: number | null }

export interface DietDay {
  date: string;
  checked: Record<string, boolean>;
  free: Record<string, FreeEntry>;
  supplements: Record<string, boolean>;
  sittings: Record<string, number[]>;
  waterMl: number;
}

export interface BodyweightEntry { date: string; weight: number }

export interface ProfileRule { from?: string; until?: string; profile: string }

export interface SafetyCues {
  enabled: boolean;
  repCap: number;
  flagRirZero: boolean;
  breathingReminder: boolean;
  suggestWeightBumpWhenAllSetsHitCap: boolean;
}

export interface Settings {
  targets: { calories: number | null; proteinG: number | null; waterGoalMl: number | null };
  safetyCues: SafetyCues;
  gymProfiles: string[];
  activeProfile: string;
  importRules: { profileByDate: ProfileRule[]; skipUndatedRows: boolean };
  diet: { items: DietItem[]; freeEntryMeals: string[]; supplements: Supplement[] };
  bodyweightUnit: 'lb' | 'kg';
  weightUnit: 'lb' | 'kg';
  distanceUnit: 'km' | 'mi';
  weeklyGainThreshold: number | null;
  restSeconds: number;
  ranges: Record<string, [number, number]>;
  optionalRegions: string[];
  showWater: boolean;
  configImported: boolean;
}

export interface CycleState { index: number; override?: { date: string; dayType: string } }
