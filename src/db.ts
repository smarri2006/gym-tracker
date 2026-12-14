import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BodyweightEntry, DayTemplate, DietDay, Exercise, Session } from './types';

interface Schema extends DBSchema {
  kv: { key: string; value: unknown };
  exercises: { key: string; value: Exercise };
  templates: { key: string; value: DayTemplate };
  sessions: { key: string; value: Session };
  diet: { key: string; value: DietDay };
  bodyweight: { key: string; value: BodyweightEntry };
}
export type StoreName = 'exercises' | 'templates' | 'sessions' | 'diet' | 'bodyweight';
export const DATA_STORES: StoreName[] = ['exercises', 'templates', 'sessions', 'diet', 'bodyweight'];

let dbp: Promise<IDBPDatabase<Schema>> | null = null;

export function db(name = 'gym-tracker'): Promise<IDBPDatabase<Schema>> {
  dbp ??= openDB<Schema>(name, 1, {
    upgrade(d) {
      d.createObjectStore('kv');
      d.createObjectStore('exercises', { keyPath: 'id' });
      d.createObjectStore('templates', { keyPath: 'id' });
      d.createObjectStore('sessions', { keyPath: 'date' });
      d.createObjectStore('diet', { keyPath: 'date' });
      d.createObjectStore('bodyweight', { keyPath: 'date' });
    }
  });
  return dbp;
}

export async function kvGet<T>(key: string): Promise<T | undefined> { return (await (await db()).get('kv', key)) as T | undefined; }
export async function kvSet(key: string, value: unknown): Promise<void> { await (await db()).put('kv', value, key); }

export async function getAll<S extends StoreName>(store: S): Promise<Schema[S]['value'][]> { return (await db()).getAll(store); }
export async function put<S extends StoreName>(store: S, value: Schema[S]['value']): Promise<void> { await (await db()).put(store, value as never); }
export async function del(store: StoreName, key: string): Promise<void> { await (await db()).delete(store, key); }

export async function putMany<S extends StoreName>(store: S, values: Schema[S]['value'][]): Promise<void> {
  const tx = (await db()).transaction(store, 'readwrite');
  await Promise.all([...values.map(v => tx.store.put(v as never)), tx.done]);
}

export interface Backup {
  app: 'gym-tracker';
  version: 1;
  exportedAt: string;
  kv: Record<string, unknown>;
  exercises: Exercise[];
  templates: DayTemplate[];
  sessions: Session[];
  diet: DietDay[];
  bodyweight: BodyweightEntry[];
}

export async function exportAll(): Promise<Backup> {
  const d = await db();
  const keys = await d.getAllKeys('kv');
  const kv: Record<string, unknown> = {};
  for (const k of keys) kv[String(k)] = await d.get('kv', k);
  return {
    app: 'gym-tracker', version: 1, exportedAt: new Date().toISOString(), kv,
    exercises: await d.getAll('exercises'), templates: await d.getAll('templates'),
    sessions: await d.getAll('sessions'), diet: await d.getAll('diet'), bodyweight: await d.getAll('bodyweight')
  };
}

/** Replace all data with a backup's contents in one transaction. */
export async function restoreAll(b: Backup): Promise<void> {
  if (b?.app !== 'gym-tracker' || b.version !== 1) throw new Error('Not a gym-tracker backup file.');
  const d = await db();
  const stores = ['kv', ...DATA_STORES] as const;
  const tx = d.transaction([...stores], 'readwrite');
  for (const s of stores) await tx.objectStore(s).clear();
  for (const [k, v] of Object.entries(b.kv ?? {})) await tx.objectStore('kv').put(v, k);
  for (const s of DATA_STORES) for (const v of (b[s] ?? []) as unknown[]) await tx.objectStore(s).put(v as never);
  await tx.done;
}
