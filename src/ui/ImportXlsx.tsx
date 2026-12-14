import { useState } from 'preact/hooks';
import type { Exercise } from '../types';
import { state, useStore, seed, importSessions, bankList } from '../store';
import { parseSheet, resolveName, guessDayType, planImport, type ParsedSheet } from '../logic/xlsxImport';
import { readWorkbook } from '../logic/xlsxAdapter';
import { profileForDate } from '../logic/config';
import { pickFile, pushSheet, closeSheet, toast } from './common';
import { openQuickAdd } from './Bank';
import { Icon } from './icons';

function Steps(props: { at: number }) {
  return (
    <div class="row gap" style={{ gap: '6px' }} aria-label={`Step ${props.at} of 3`}>
      {[1, 2, 3].map(i => <span key={i} style={{ flex: 1, height: '3px', borderRadius: '2px', background: i <= props.at ? 'var(--accent)' : 'var(--s3)' }} />)}
    </div>
  );
}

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
      <div class="stack" style={{ gap: '18px' }}>
        <div class="center" style={{ padding: '18px 0 4px' }}><Icon name="file" size={44} class="accent" stroke={1.3} /></div>
        <p class="dim" style={{ margin: 0, textAlign: 'center' }}>Bring in your old tracker workbook. Column A is the date and row 3 holds exercise names.</p>
        <p class="muted small" style={{ margin: 0, textAlign: 'center' }}>Nothing is uploaded. The file is read on this phone.</p>
        <button class="btn primary block" disabled={busy} onClick={load}>{busy ? 'Reading…' : 'Choose .xlsx file'}</button>
      </div>
    );
  }

  const sheets = parsed!.sheets;

  if (step === 'sheets') {
    return (
      <div class="stack">
        <Steps at={1} />
        <div class="over">{parsed!.fileName}</div>
        <div class="dim small">Match each sheet to a day.</div>
        {sheets.map(s => (
          <div class="panel stack tight" key={s.name}>
            <div class="serif" style={{ fontSize: '1.15rem' }}>{s.name}</div>
            <div class="muted tiny">{s.headers.length} exercises · {s.rows.length} dated rows{s.skippedRows ? ` · ${s.skippedRows} rows without a date skipped` : ''}</div>
            <select class="select" value={sheetDay[s.name] ?? ''} onChange={e => setSheetDay({ ...sheetDay, [s.name]: (e.target as HTMLSelectElement).value || null })}>
              <option value="">Skip this sheet</option>
              {Object.keys(seed.dayTypes).filter(d => d !== 'rest').map(d => <option key={d} value={d}>{state.templates.get(d)?.name ?? d}</option>)}
            </select>
          </div>
        ))}
        <button class="btn primary block" disabled={!Object.values(sheetDay).some(Boolean)} onClick={goNames}>Next: exercise names</button>
      </div>
    );
  }

  const names = Object.keys(nameMap).sort();
  const unmatched = names.filter(n => !nameMap[n]);
  const bank = [...bankList()].sort((a, b) => a.name.localeCompare(b.name));

  if (step === 'names') {
    return (
      <div class="stack">
        <Steps at={2} />
        <div class="dim small">{names.length} names, {unmatched.length} not matched. Unmatched names are skipped unless you pick an exercise.</div>
        {names.map(n => (
          <div class="panel stack tight" key={n} style={!nameMap[n] ? { boxShadow: 'inset 3px 0 0 var(--muted)' } : confirmNames.has(n) ? { boxShadow: 'inset 3px 0 0 var(--accent)' } : undefined}>
            <div class="row between"><span class="serif" style={{ fontSize: '1.1rem' }}>{n}</span>{confirmNames.has(n) && <span class="badge accent">Confirm</span>}{!nameMap[n] && <span class="badge">Skipped</span>}</div>
            <select class="select" value={nameMap[n] ?? ''} onChange={e => {
              setNameMap({ ...nameMap, [n]: (e.target as HTMLSelectElement).value || null });
              const c = new Set(confirmNames); c.delete(n); setConfirmNames(c);
            }}>
              <option value="">Skip (don't import)</option>
              {bank.map(ex => <option key={ex.id} value={ex.id}>{ex.name}{ex.custom ? ' (custom)' : ''}</option>)}
            </select>
            <div class="row gap">
              {confirmNames.has(n) && <button class="btn sm" onClick={() => { const c = new Set(confirmNames); c.delete(n); setConfirmNames(c); }}><Icon name="check" size={16} />Looks right</button>}
              {!nameMap[n] && <button class="btn ghost sm" onClick={() => createCustom(n, id => setNameMap(m => ({ ...m, [n]: id })))}><Icon name="plus" size={16} />Create custom</button>}
            </div>
          </div>
        ))}
        <div class="row gap">
          <button class="btn outline grow" onClick={() => setStep('sheets')}>Back</button>
          <button class="btn primary grow" onClick={() => setStep('preview')}>Preview</button>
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
      <Steps at={3} />
      <div class="row" style={{ justifyContent: 'space-around', padding: '8px 0' }}>
        {([['Sessions', plan.stats.sessions], ['Exercises', plan.stats.entries], ['Sets', plan.stats.sets]] as const).map(([l, v]) => (
          <div class="center" key={l}><div class="serif num" style={{ fontSize: '2.2rem', lineHeight: 1.1 }}>{v}</div><div class="label">{l}</div></div>
        ))}
      </div>
      {range && <div class="over center small">{range}</div>}
      <div class="list">
        {Object.entries(plan.stats.byProfile).map(([p, n]) => <div class="item" key={p} style={{ minHeight: '46px' }}><span class="item-main dim">{p}</span><span class="num">{n} sessions</span></div>)}
        <div class="item" style={{ minHeight: '46px' }}><span class="item-main muted small">Already imported</span><span class="num muted">{plan.stats.duplicates}</span></div>
        <div class="item" style={{ minHeight: '46px' }}><span class="item-main muted small">Unmapped names</span><span class="num muted">{plan.stats.unmapped}</span></div>
        <div class="item" style={{ minHeight: '46px' }}><span class="item-main muted small">Rows without a date</span><span class="num muted">{skipped}</span></div>
        <div class="item" style={{ minHeight: '46px' }}><span class="item-main muted small">Empty or invalid sets dropped</span><span class="num muted">{dropped}</span></div>
      </div>
      {unruled > 0 && (
        <label class="setting"><span class="setting-text"><span>Unassigned sessions</span><span class="muted small">{unruled} match no date rule</span></span>
          <select class="select" style={{ width: 'auto' }} value={fallback} onChange={e => setFallback((e.target as HTMLSelectElement).value)}>
            {state.settings.gymProfiles.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      )}
      <div class="row gap">
        <button class="btn outline grow" onClick={() => setStep('names')}>Back</button>
        <button class="btn primary grow" disabled={plan.stats.entries === 0} onClick={async () => {
          await importSessions(plan.sessions);
          toast(`Imported ${plan.stats.sets} sets`);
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
