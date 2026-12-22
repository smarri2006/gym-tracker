import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { cellDate, headerName, parseSheet, planImport, resolveName, guessDayType } from '../src/logic/xlsxImport';
import { readWorkbook } from '../src/logic/xlsxAdapter';
import { buildSampleWorkbook } from '../scripts/sample-workbook.mjs';
import { bank, seed } from './fixtures';

const bankList = [...bank.values()];

describe('cells', () => {
  it('header first line only', () => {
    expect(headerName('Pec Dec\n(Chest)')).toBe('Pec Dec');
    expect(headerName('Leg Press (Quads)')).toBe('Leg Press');
    expect(headerName('Lateral Raise (Machine)\n(Side delts)')).toBe('Lateral Raise (Machine)');
    expect(headerName('Lateral Raise (Side delts)')).toBe('Lateral Raise');
    expect(headerName(5)).toBeNull();
  });
  it('dates', () => {
    expect(cellDate('Week 1')).toBeNull();
    expect(cellDate('2025-02-30')).toBeNull();
    expect(cellDate('3/4/2025')).toBe('2025-03-04');
    expect(cellDate(45658)).toBe('2025-01-01');
    expect(cellDate(12)).toBeNull();
  });
  it('aliases', () => {
    expect(resolveName('Seated Rows', bankList)).toEqual({ id: 'seated_row', confirm: false });
    expect(resolveName('Tricep Cable Extensions', bankList)).toEqual({ id: 'triceps_pushdown', confirm: true });
    expect(resolveName('Converging Chest Press', bankList).id).toBe('converging_chest_press');
    expect(resolveName('Seated Calf Raise', bankList).id).toBe('seated_calf_raise');
    expect(resolveName('Hip Adduction', bankList).id).toBe('hip_adduction');
    expect(resolveName('Mystery Move', bankList).id).toBeNull();
    expect(guessDayType('Shoulders Arms Forearms')).toBe('arms_shoulders');
  });
});

describe('sample workbook import', () => {
  const wb = XLSX.read(XLSX.write(buildSampleWorkbook(XLSX), { type: 'array', bookType: 'xlsx' }), { type: 'array' });
  const raw = readWorkbook(XLSX, wb);
  const parsed = raw.map(parseSheet);

  it('reads three sheets with headers from merged row 3', () => {
    expect(parsed.map(p => p.name)).toEqual(['Chest Back Abs', 'Shoulders Arms Forearms', 'Legs']);
    expect(parsed[0].headers.map(h => h.name)).toContain('Seated Rows');
    expect(parsed[0].headers[0].col).toBe(1);
  });

  it('skips undated/label rows and drops bad sets without NaN or negatives', () => {
    const cb = parsed[0];
    expect(cb.skippedRows).toBeGreaterThan(0);
    for (const p of parsed) for (const r of p.rows) for (const e of r.exercises) {
      for (const s of e.sets) {
        expect(Number.isFinite(s.weight) && s.weight >= 0).toBe(true);
        expect(Number.isInteger(s.reps) && s.reps > 0).toBe(true);
      }
      if (e.warmup !== null) expect(Number.isFinite(e.warmup) && e.warmup >= 0).toBe(true);
    }
    expect(cb.droppedSets).toBeGreaterThan(0);
  });

  it('plans an idempotent import with profiles by date', () => {
    const names = new Set(parsed.flatMap(p => p.headers.map(h => h.name)));
    const nameMap = Object.fromEntries([...names].map(n => [n, resolveName(n, bankList).id]));
    const sheetDay = Object.fromEntries(parsed.map(p => [p.name, guessDayType(p.name)]));
    const rules = [{ until: '2025-01-31', profile: 'Gym A' }, { from: '2025-02-01', profile: 'Gym B' }];
    const plan = planImport(parsed, sheetDay, nameMap, rules, 'Gym A', []);
    expect(plan.stats.sessions).toBeGreaterThan(0);
    expect(plan.stats.byProfile['Gym A']).toBeGreaterThan(0);
    expect(plan.stats.byProfile['Gym B']).toBeGreaterThan(0);
    for (const s of plan.sessions) for (const e of s.entries) for (const st of e.sets) {
      expect(Number.isNaN(st.weight)).toBe(false);
      expect((st.weight ?? 0) >= 0 && (st.reps ?? 0) > 0).toBe(true);
    }
    const again = planImport(parsed, sheetDay, nameMap, rules, 'Gym A', plan.sessions);
    expect(again.stats.entries).toBe(0);
    expect(again.stats.duplicates).toBe(plan.stats.entries);
    expect(Object.keys(seed.dayTypes)).toContain(plan.sessions[0].dayType);
  });
});
