import { useMemo, useState } from 'preact/hooks';
import { state, useStore, historyPromptContext, historyPlanContext, importHistory } from '../store';
import { historyPrompt, planHistory, type HistoryPlan } from '../logic/historyImport';
import { extractConfigJson } from '../logic/setupPrompt';
import { parseISODate } from '../logic/dates';
import { pushSheet, closeSheet, toast, Toggle } from './common';

const prompt = () => historyPrompt(historyPromptContext());

/** Past workouts from anywhere: an AI turns old logs into the import format, then they're pasted here. */
export function HistoryCard() {
  const st = useStore();
  const [show, setShow] = useState(false);
  const text = useMemo(() => (show ? prompt() : ''), [show, st.split, st.exercises.size, st.settings]);
  return (
    <section class="setup-card alt">
      <div class="over" style={{ color: 'var(--accent-hi)' }}>Past workouts</div>
      <h3>Bring in your history with AI</h3>
      <div class="dim small">Spreadsheets, notes, screenshots: any AI can turn them into the app's format. It fixes typos, works out which exercises were one side at a time, checks odd numbers with you, and finds your split.</div>
      <ol class="steps dim small">
        <li>Copy the workouts prompt.</li>
        <li>Paste it into any AI chat, then share your old logs.</li>
        <li>Copy the JSON it replies with, then tap Paste workouts.</li>
      </ol>
      <div class="row gap wrap">
        <button class="btn primary sm" onClick={copyHistoryPrompt}>Copy prompt</button>
        <button class="btn outline sm" onClick={openPasteHistory}>Paste workouts</button>
        <button class="btn ghost sm" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Hide prompt' : 'Show prompt'}</button>
      </div>
      {show && <textarea class="text prompt-text" readOnly rows={12} value={text} aria-label="Workouts prompt" />}
    </section>
  );
}

async function copyHistoryPrompt() {
  const text = prompt();
  try {
    await navigator.clipboard.writeText(text);
    toast('Prompt copied. Paste it into any AI chat.');
  } catch {
    pushSheet('Workouts prompt', () => (
      <div class="stack" style={{ gap: '12px' }}>
        <span class="dim small">Select all of this, copy it, and paste it into any AI chat.</span>
        <textarea class="text prompt-text" readOnly rows={16} value={text} aria-label="Workouts prompt" ref={el => { if (el) requestAnimationFrame(() => el.select()); }} />
      </div>
    ));
  }
}

export function openPasteHistory() {
  const id = pushSheet('Paste workouts', () => <PasteHistory done={() => closeSheet(id)} />);
}

const fmtDay = (iso: string) => parseISODate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const dayName = (id: string) => (id === 'rest' ? 'Rest' : state.templates.get(id)?.name ?? id);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function PasteHistory(props: { done: () => void }) {
  useStore();
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);
  const [useSplit, setUseSplit] = useState(true);
  const [busy, setBusy] = useState(false);
  const canRead = typeof navigator.clipboard?.readText === 'function';

  const plan = useMemo((): HistoryPlan | Error | null => {
    if (!raw) return null;
    try { return planHistory(raw, historyPlanContext(), useSplit); } catch (e) { return e as Error; }
  }, [raw, useSplit]);

  const review = () => {
    try {
      const v = extractConfigJson(text, 'workout data') as Record<string, unknown>;
      if (!('workouts' in v) && !('split' in v) && !('bodyweight' in v)) throw new Error('This looks like a config, not workout data. Paste config from the setup card instead, or ask the AI for the workouts JSON.');
      setUseSplit(true); setRaw(v);
    } catch (e) { setErr((e as Error).message); }
  };

  if (!raw || !plan || plan instanceof Error) {
    return (
      <div class="stack" style={{ gap: '12px' }}>
        <span class="dim small">Paste the JSON the AI gave you. The whole reply is fine: the app finds the JSON in it. You'll see what's in it before anything is saved.</span>
        <textarea class="text prompt-text" rows={10} placeholder='{ "workouts": [ … ] }' aria-label="Workout data" value={text} onInput={e => { setText((e.target as HTMLTextAreaElement).value); setErr(''); setRaw(null); }} />
        {canRead && (
          <button class="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={async () => {
            try { setText(await navigator.clipboard.readText()); setErr(''); setRaw(null); } catch { setErr('Could not read the clipboard. Long-press the box above and tap Paste.'); }
          }}>Paste from clipboard</button>
        )}
        {(err || plan instanceof Error) && <div class="notice warn small" role="alert">{err || (plan as Error).message}</div>}
        <button class="btn primary block" disabled={!text.trim()} onClick={review}>Review</button>
      </div>
    );
  }

  const s = plan.stats;
  const fileHasSplit = !!raw.split && typeof raw.split === 'object';
  const nothing = !plan.sessions.length && !plan.bodyweight.length && !plan.split;
  const range = s.from ? (s.from === s.to ? fmtDay(s.from) : `${fmtDay(s.from)} – ${fmtDay(s.to!)}`) : '';
  const rows: [string, string][] = [];
  if (plan.exercises.length) rows.push([`New ${plan.exercises.length === 1 ? 'exercise' : 'exercises'}`, plan.exercises.map(e => e.name).join(', ')]);
  if (plan.templates.length) rows.push(['Days outside the split', plan.templates.map(t => t.name).join(', ')]);
  if (plan.gyms.length) rows.push([`New ${plan.gyms.length === 1 ? 'gym' : 'gyms'}`, plan.gyms.join(', ')]);
  if (plan.bodyweight.length) rows.push(['Bodyweight', plural(plan.bodyweight.length, 'entry', 'entries')]);
  const already = [s.duplicates && plural(s.duplicates, 'exercise'), s.bodyweightLogged && plural(s.bodyweightLogged, 'bodyweight entry', 'bodyweight entries')].filter(Boolean);
  if (already.length) rows.push(['Already logged, skipped', already.join(', ')]);

  return (
    <div class="stack">
      <div class="row" style={{ justifyContent: 'space-around', padding: '8px 0' }}>
        {([['Workouts', s.workouts], ['Exercises', s.entries], ['Sets', s.sets]] as const).map(([l, v]) => (
          <div class="center" key={l}><div class="serif num" style={{ fontSize: '2.2rem', lineHeight: 1.1 }}>{v}</div><div class="label">{l}</div></div>
        ))}
      </div>
      {range && <div class="over center small">{range}</div>}
      {rows.length > 0 && (
        <div class="list">
          {rows.map(([l, v]) => (
            <div class="item" key={l} style={{ minHeight: '46px' }}>
              <span class="item-main"><span class="muted small">{l}</span><span class="dim small">{v}</span></span>
            </div>
          ))}
        </div>
      )}
      {fileHasSplit && (
        plan.splitIsCurrent
          ? <div class="notice small">The split in the data is already your split.</div>
          : (
            <div class="panel stack tight">
              <Toggle label="Use this as my split" sub={useSplit ? 'Workouts are filed under its days, and the rotation picks up after your latest one.' : `Workouts are filed under the days of ${state.split.name} where they match.`} checked={useSplit} onChange={setUseSplit} />
              {plan.split && (
                <div class="stack tight">
                  <div class="serif" style={{ fontSize: '1.15rem' }}>{plan.split.name}</div>
                  <div class="dim small">{plan.split.days.map(d => plan.splitTemplates.find(t => t.id === d)?.name ?? dayName(d)).join(' · ')}</div>
                </div>
              )}
            </div>
          )
      )}
      {plan.warnings.length > 0 && (
        <div class="notice warn small" role="status" style={{ alignItems: 'flex-start' }}>
          <ul style={{ margin: 0, paddingLeft: '1.1em', display: 'flex', flexDirection: 'column', gap: '4px' }}>{plan.warnings.map(w => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      {nothing && <div class="notice small" role="status">Nothing new to import{s.duplicates ? ': everything in it is logged already' : ''}.</div>}
      <div class="row gap">
        <button class="btn outline grow" onClick={() => setRaw(null)}>Back</button>
        <button class="btn primary grow" disabled={nothing || busy} onClick={async () => {
          setBusy(true);
          try {
            await importHistory(plan);
            props.done();
            toast(s.workouts ? `Imported ${plural(s.workouts, 'workout')}` : plan.split ? 'Split saved' : 'Imported');
          } catch (e) { setErr(`Could not import: ${(e as Error).message}`); setRaw(null); } finally { setBusy(false); }
        }}>{s.workouts ? `Import ${plural(s.workouts, 'workout')}` : 'Import'}</button>
      </div>
    </div>
  );
}
