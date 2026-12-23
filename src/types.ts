export type RegionView = 'front' | 'back' | 'both';
export interface Region { id: string; name: string; view: RegionView; group: string }

export type Tracking = 'weight_reps' | 'bodyweight_reps' | 'assisted_reps' | 'duration_distance';
export type Strain = 'low' | 'moderate' | 'high';
/** both = always both sides together, either = user picks when logging, single = always one side at a time. */
export type SidesMode = 'both' | 'either' | 'single';

export interface Exercise {
  id: string;
  name: string;
  group: string;
  equipment: string;
  tracking: Tracking;
  strain: Strain;
  muscles: Record<string, number>;
  tip: string;
  sides?: SidesMode;
  custom?: boolean;
  oneOff?: boolean;
  favorite?: boolean;
  userEdited?: boolean;
}

export interface DayTemplate { id: string; name: string; main: string[]; extras: string[] }

/**
 * The user's training split: a rotation of day template ids (or 'rest') that repeats.
 * A day can appear more than once; every slot that uses it shares one template.
 */
export interface Split { name: string; days: string[] }

export interface Seed {
  meta: { version: number };
  regions: Region[];
  defaultTargets: { windowDays: number; ranges: Record<string, [number, number]>; optionalRegions: string[] };
  exercises: Exercise[];
  dayTypes: Record<string, { name: string; main: string[]; extras: string[] }>;
  cycle: string[];
}

/** Why a set was marked faulty: the reps happened, but they were not good reps. */
export type FaultReason = 'heavy' | 'form' | 'partial' | 'other';

/** Stored values are always numbers or null: raw text never reaches the DB. */
export interface SetRow {
  weight: number | null;
  reps: number | null;
  rir: number | null;
  done: boolean;
  /** One-side sets only: separate reps for left and right. `reps` then holds the lower one. */
  split?: { l: number | null; r: number | null };
  /**
   * Set when the reps were not clean (too heavy, form broke down, partials). A faulty set still
   * counts as work done, but is left out of records, top sets, bump suggestions and prefills.
   */
  fault?: FaultReason;
}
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
  /** Unset on older entries, where it was never recorded. 'single' = weight and reps are per side. */
  side?: 'both' | 'single';
  note?: string;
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
  /** When it was last changed (ms). An open workout is saved by itself some hours after this. */
  changedAt?: number;
}

export interface Macros { kcal: number; proteinG: number }

interface DietItemBase {
  id: string;
  meal: string;
  label: string;
  /** Left out of the "required" totals. */
  optional?: boolean;
  /** A rough credit for food that isn't tracked exactly. */
  assumed?: boolean;
  flexible?: boolean;
}
/** Eaten or not, with fixed macros. Items saved before counters existed have no type. */
export interface CheckItem extends DietItemBase, Macros {
  type?: 'check';
  maxPerSitting?: { amount: number; unit: string };
}
/** Counted by the piece, with no upper limit. */
export interface CounterItem extends DietItemBase {
  type: 'counter';
  unit: string;
  step: number;
  perUnit: Macros;
  suggestedDaily: number | null;
}
export type DietItem = CheckItem | CounterItem;
export interface Supplement { id: string; label: string; optional?: boolean }

/** A meal typed in by hand ("Add a meal"). */
export interface FreeEntry { text: string; kcal: number | null; proteinG: number | null }

export interface DietDay {
  date: string;
  checked: Record<string, boolean>;
  /** Counter items: how many. Days saved before counters existed don't have it. */
  counts?: Record<string, number>;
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

/** The user's own settings for one exercise, kept apart from the bank so seed updates never touch them. */
export interface ExercisePrefs { note?: string; restSeconds?: number; sides?: SidesMode }

export interface WaterTracker {
  /** Size of one glass. */
  glassMl: number;
  /** Glasses the bar shows. */
  barMax: number;
  /** Glasses per tap. */
  step: number;
  /** Goals in glasses by kind of day. Null falls back to `default`, then to targets.waterGoalMl. */
  goalGlasses: { rest: number | null; default: number | null; training: number | null };
}

export interface Settings {
  targets: { calories: number | null; proteinG: number | null; waterGoalMl: number | null };
  safetyCues: SafetyCues;
  gymProfiles: string[];
  activeProfile: string;
  importRules: { profileByDate: ProfileRule[]; skipUndatedRows: boolean };
  diet: { items: DietItem[]; supplements: Supplement[] };
  bodyweightUnit: 'lb' | 'kg';
  weightUnit: 'lb' | 'kg';
  distanceUnit: 'km' | 'mi';
  weeklyGainThreshold: number | null;
  restSeconds: number;
  /** Working sets each new exercise starts with. */
  defaultSets: 2 | 3;
  /** Play the rest alarm through a media track so it can still sound with the app in the background. */
  backgroundAlarm: boolean;
  keepAwake: boolean;
  /** Which body the muscle map and form animations draw. */
  gender: 'male' | 'female';
  exercisePrefs: Record<string, ExercisePrefs>;
  ranges: Record<string, [number, number]>;
  optionalRegions: string[];
  showWater: boolean;
  water: WaterTracker;
  /** Off for people who only track workouts: hides the Diet tab and diet targets. */
  trackDiet: boolean;
  configImported: boolean;
}

export interface CycleState {
  index: number;
  /** The first date this position is for: the day after a finished workout. Tells when a rest day is over. */
  since?: string;
  override?: { date: string; dayType: string };
}
