import { useState } from 'preact/hooks';
import type { Exercise } from '../types';
import { state, useStore, seed, importSessions, bankList } from '../store';
import { parseSheet, resolveName, guessDayType, planImport, type ParsedSheet } from '../logic/xlsxImport';
import { readWorkbook } from '../logic/xlsxAdapter';
import { profileForDate } from '../logic/config';
import { pickFile, pushSheet, closeSheet, toast } from './common';
import { openQuickAdd } from './Bank';

export function openXlsxImport() {
  const id = pushSheet('Import workouts', () => <ImportFlow onDone={() => closeSheet(id)} />);
}

interface Parsed { sheets: ParsedSheet[]; fileName: string }

function ImportFlow(props: { onDone: () => void }) {
  useStore();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetDay, setSheetDay] = useState<Record<string, string | null>>({});
  const [nameMap, setNameMap] = useState<Record<string, string | null>>({});
  const [confirmNames, setConfirmNames] = useState<Set<string>>(new Set());
  const [step, setStep] = useState<'pick' | 'sheets' | 'names' | 'preview'>('pick');
  const [fallback, setFallback] = useState(state.settings.activeProfile);

  const load = async () => {
    const f = await pickFile('.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (!f) return;
    setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellFormula: false, cellHTML: false, cellDates: false });
      const sheets = readWorkbook(XLSX, wb).map(parseSheet);
      setParsed({ sheets, fileName: f.name });
      setSheetDay(Object.fromEntries(sheets.map(s => [s.name, s.headers.length ? guessDayType(s.name) : null])));
      setStep('sheets');
    } catch (e) {
      alert(`Could not read that file: ${(e as Error).message}`);
    } finally { setBusy(false); }
  };

  const goNames = () => {
    const names = new Set(parsed!.sheets.filter(s => sheetDay[s.name]).flatMap(s => s.headers.map(h => h.name)));
    const map: Record<string, string | null> = {}; const conf = new Set<string>();
    for (const n of names) {
      const r = resolveName(n, bankList());
      map[n] = nameMap[n] !== undefined ? nameMap[n] : r.id;
      if (r.confirm) conf.add(n);
    }
    setNameMap(map); setConfirmNames(conf); setStep('names');
  };

  if (step === 'pick') {
    return (
      <div class="stack">
        <p class="small">Pick your old tracker workbook. Column A is the date, row 3 holds exercise headers. Nothing is uploaded; the file is read on this device.</p>
        <button class="btn primary" disabled={busy} onClick={load}>{busy ? 'Reading…' : 'Choose .xlsx file'}</button>
      </div>
    );
  }

  const sheets = parsed!.sheets;

  if (step === 'sheets') {
    return (
      <div class="stack">
        <div class="muted small">{parsed!.fileName}: map each sheet to a day type.</div>
        {sheets.map(s => (
          <div class="card" key={s.name}>
            <div><b>{s.name}</b></div>
            <div class="muted small">{s.headers.length} exercises · {s.rows.length} dated rows · {s.skippedRows} rows skipped (no real date)</div>
            <select class="select" value={sheetDay[s.name] ?? ''} onChange={e => setSheetDay({ ...sheetDay, [s.name]: (e.target as HTMLSelectElement).value || null })}>
              <option value="">Skip this sheet</option>
              {Object.keys(seed.dayTypes).filter(d => d !== 'rest').map(d => <option key={d} value={d}>{state.templates.get(d)?.name ?? d}</option>)}
            </select>
          </div>
        ))}
        <button class="btn primary" disabled={!Object.values(sheetDay).some(Boolean)} onClick={goNames}>Next: review exercise names</button>
      </div>
    );
  }

  const names = Object.keys(nameMap).sort();
  const unmatched = names.filter(n => !nameMap[n]);
  const bank = [...bankList()].sort((a, b) => a.name.localeCompare(b.name));

  if (step === 'names') {
    return (
      <div class="stack">
        <div class="muted small">{names.length} names · {unmatched.length} unmatched. Unmatched names are skipped unless you map them.</div>
        {names.map(n => (
          <div class={`card ${!nameMap[n] ? 'warn-card' : confirmNames.has(n) ? 'confirm-card' : ''}`} key={n}>
            <div class="row between"><b>{n}</b>{confirmNames.has(n) && <span class="badge warn">Please confirm</span>}</div>
            <select class="select" value={nameMap[n] ?? ''} onChange={e => {
              setNameMap({ ...nameMap, [n]: (e.target as HTMLSelectElement).value || null });
              const c = new Set(confirmNames); c.delete(n); setConfirmNames(c);
            }}>
              <option value="">Skip (don't import)</option>
              {bank.map(ex => <option key={ex.id} value={ex.id}>{ex.name}{ex.custom ? ' (custom)' : ''}</option>)}
            </select>
            <div class="row gap">
              {confirmNames.has(n) && <button class="btn small-btn" onClick={() => { const c = new Set(confirmNames); c.delete(n); setConfirmNames(c); }}>Looks right</button>}
              {!nameMap[n] && <button class="btn small-btn" onClick={() => createCustom(n, id => setNameMap(m => ({ ...m, [n]: id })))}>Create custom…</button>}
            </div>
          </div>
        ))}
        <div class="row gap">
          <button class="btn grow" onClick={() => setStep('sheets')}>Back</button>
          <button class="btn primary grow" onClick={() => setStep('preview')}>Next: preview</button>
        </div>
      </div>
    );
  }

  // preview
  const plan = planImport(sheets, sheetDay, nameMap, state.settings.importRules.profileByDate, fallback, [...state.sessions.values()]);
  const unruled = plan.sessions.filter(s => !state.sessions.has(s.date) && !profileForDate(s.date, state.settings.importRules.profileByDate)).length;
  const skipped = sheets.reduce((a, s) => a + s.skippedRows, 0);
  const dropped = sheets.reduce((a, s) => a + s.droppedSets, 0);
  const range = plan.sessions.length ? `${plan.sessions[0].date} → ${plan.sessions[plan.sessions.length - 1].date}` : '';

  return (
    <div class="stack">
      <div class="card">
        <h3>Preview</h3>
        <div>{plan.stats.sessions} sessions · {plan.stats.entries} exercises · {plan.stats.sets} sets</div>
        {range && <div class="muted small">{range}</div>}
        {Object.entries(plan.stats.byProfile).map(([p, n]) => <div class="small" key={p}>{p}: {n} sessions</div>)}
        <div class="muted small">
          Already imported (skipped): {plan.stats.duplicates} · Unmapped names: {plan.stats.unmapped} ·
          Non-date rows skipped: {skipped} · Empty/invalid sets dropped: {dropped}
        </div>
      </div>
      {unruled > 0 && (
        <label class="toggle-row"><span>{unruled} session(s) match no date rule. Assign to:</span>
          <select class="select short" value={fallback} onChange={e => setFallback((e.target as HTMLSelectElement).value)}>
            {state.settings.gymProfiles.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      )}
      <div class="row gap">
        <button class="btn grow" onClick={() => setStep('names')}>Back</button>
        <button class="btn primary grow" disabled={plan.stats.entries === 0} onClick={async () => {
          await importSessions(plan.sessions);
          toast(`Imported ${plan.stats.sets} sets across ${plan.stats.sessions} sessions.`);
          props.onDone();
        }}>Import {plan.stats.entries} exercises</button>
      </div>
    </div>
  );
}

function createCustom(name: string, onCreated: (id: string) => void) {
  const base = 'custom_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  let id = base; let k = 2; while (state.exercises.has(id)) id = `${base}_${k++}`;
  const stub: Exercise = { id, name, group: 'custom', equipment: 'machine', tracking: 'weight_reps', strain: 'low', muscles: {}, tip: '', custom: true };
  openQuickAdd(stub, ex => onCreated(ex.id));
}
