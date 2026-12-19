import { useState } from 'preact/hooks';
import { state, useStore, saveSettings, setDefaultSets, importConfig, exportBackup, restoreBackup, regions, seed, resetTemplate, setCycleIndex, saveTemplate } from '../store';
import type { SafetyCues, Settings } from '../types';
import { NumField, Toggle, Setting, pickFile, saveBlob, toast, confirmDialog, pushSheet, closeSheet } from './common';
import { Icon, type IconName } from './icons';
import { openBank, openQuickAdd } from './Bank';
import { openXlsxImport } from './ImportXlsx';
import { fmtDate } from '../logic/dates';
import { canKeepAwake } from './wake';
import { SETUP_PROMPT, extractConfigJson } from '../logic/setupPrompt';

export function SettingsView() {
  const st = useStore();
  const s = st.settings;
  const [newProfile, setNewProfile] = useState('');
  const [showRanges, setShowRanges] = useState(false);
  const cues = (patch: Partial<SafetyCues>) => saveSettings({ safetyCues: { ...s.safetyCues, ...patch } });
  const targets = (patch: Partial<Settings['targets']>) => saveSettings({ targets: { ...s.targets, ...patch } });

  const importCfg = async () => {
    const f = await pickFile('.json,application/json'); if (!f) return;
    try {
      const warnings = await importConfig(JSON.parse(await f.text()));
      toast(warnings.length ? `Imported with ${warnings.length} warning(s)` : 'Config imported');
      if (warnings.length) alert(warnings.join('\n'));
    } catch (e) { alert(`Could not import config: ${(e as Error).message}`); }
  };

  return (
    <div class="view">
      <header>
        <div class="over">Setup, data and preferences</div>
        <h1>Settings</h1>
      </header>

      <SetupCard done={s.configImported} />

      <section class="section">
        <span class="label">Your data</span>
        <div class="list">
          <Row icon="file" title="Import config file" sub={s.configImported ? 'Imported. Import again to update.' : 'A .json config file, if you already have one'} onClick={importCfg} />
          <Row icon="upload" title="Import workouts" sub="From your old .xlsx tracker" onClick={() => openXlsxImport()} />
          <Row icon="download" title="Export backup" sub={`Last backup: ${st.lastBackupAt ? fmtDate(st.lastBackupAt.slice(0, 10)) : 'never'}`} onClick={async () => {
            const blob = await exportBackup();
            await saveBlob(blob, `gym-tracker-backup-${st.today}.json`);
          }} />
          <Row icon="calendar" title="Restore from backup" sub="Replaces everything on this device" onClick={async () => {
            const f = await pickFile('.json,application/json'); if (!f) return;
            if (!confirmDialog('Restoring replaces ALL data on this device with the backup. Continue?')) return;
            try { await restoreBackup(JSON.parse(await f.text())); toast('Backup restored'); }
            catch (e) { alert(`Restore failed: ${(e as Error).message}`); }
          }} />
        </div>
        <span class="muted tiny">Storage {st.persisted === null ? 'status unknown' : st.persisted ? 'is persistent' : 'may be cleared by the browser, so export a backup now and then'}.</span>
      </section>

      <section class="section">
        <span class="label">Training</span>
        <div class="list">
          <Row icon="search" title="Exercise bank" sub={`${st.exercises.size} exercises`} onClick={() => openBank({ mode: 'browse' })} />
          <Row icon="plus" title="New custom exercise" onClick={() => openQuickAdd()} />
          {Object.keys(seed.dayTypes).filter(d => d !== 'rest').map(d => (
            <Row key={d} icon="dumbbell" title={`${st.templates.get(d)?.name ?? d} template`} sub={`${st.templates.get(d)?.main.length ?? 0} main · ${st.templates.get(d)?.extras.length ?? 0} extras`} onClick={() => openTemplate(d)} />
          ))}
        </div>
        <Setting label="Today is cycle day">
          <select class="select short" style={{ width: 'auto' }} value={st.cycle.index % seed.cycle.length} onChange={e => setCycleIndex(Number((e.target as HTMLSelectElement).value))}>
            {seed.cycle.map((d, i) => <option key={i} value={i}>{i + 1} · {st.templates.get(d)?.name ?? d}</option>)}
          </select>
        </Setting>
        <Setting label="Gender" sub="Picks the body shown in the muscle map and form animations.">
          <span class="seg" style={{ width: '170px' }}>
            {(['male', 'female'] as const).map(g => <button key={g} class={s.gender === g ? 'on' : ''} aria-pressed={s.gender === g} onClick={e => { e.preventDefault(); void saveSettings({ gender: g }); }}>{g === 'male' ? 'Male' : 'Female'}</button>)}
          </span>
        </Setting>
        <Setting label="Sets per exercise" sub="How many sets each exercise starts with. Add or remove sets during a workout as usual.">
          <span class="seg" style={{ width: '120px' }}>
            {([2, 3] as const).map(n => <button key={n} class={(s.defaultSets === 2 ? 2 : 3) === n ? 'on' : ''} aria-pressed={(s.defaultSets === 2 ? 2 : 3) === n} onClick={e => { e.preventDefault(); void setDefaultSets(n); }}>{n}</button>)}
          </span>
        </Setting>
        <Setting label="Rest timer" sub="Seconds, starts when you tick a set. Change it per exercise from its ⋯ menu."><NumField kind="count" class="short" value={s.restSeconds} onChange={n => n && saveSettings({ restSeconds: Math.round(n) })} /></Setting>
        <Toggle label="Rest alarm in the background" sub="Rings even with the app closed or the phone locked, and on silent. While a rest runs, music from other apps pauses." checked={s.backgroundAlarm} onChange={v => saveSettings({ backgroundAlarm: v })} />
        <Toggle label="Keep screen awake" sub={canKeepAwake() ? 'From your first set until you finish the workout' : 'This browser does not support it'} checked={s.keepAwake} onChange={v => saveSettings({ keepAwake: v })} />
      </section>

      <section class="section">
        <span class="label">Gym profiles</span>
        <span class="muted small">History and prefills compare only within a profile.</span>
        <div class="list">
          {s.gymProfiles.map(p => (
            <div class="item" key={p}>
              <button class="link-reset item-main row gap" style={{ flexDirection: 'row', alignItems: 'center' }} onClick={() => saveSettings({ activeProfile: p })}>
                <span class={`tick ${s.activeProfile === p ? 'on' : ''}`} style={{ width: '24px', height: '24px' }}>{s.activeProfile === p && <Icon name="check" size={14} stroke={2.6} />}</span>
                <span class="item-title" style={{ fontSize: '1.1rem' }}>{p}</span>
              </button>
              {s.gymProfiles.length > 1 && (
                <button class="icon-btn" aria-label={`Remove ${p}`} onClick={() => {
                  if (!confirmDialog(`Remove profile "${p}"? Sessions keep their label.`)) return;
                  const left = s.gymProfiles.filter(x => x !== p);
                  void saveSettings({ gymProfiles: left, activeProfile: s.activeProfile === p ? left[0] : s.activeProfile });
                }}><Icon name="trash" size={18} class="muted" /></button>
              )}
            </div>
          ))}
        </div>
        <div class="row gap">
          <input class="text grow" placeholder="New profile name" value={newProfile} onInput={e => setNewProfile((e.target as HTMLInputElement).value)} />
          <button class="btn outline" onClick={() => {
            const n = newProfile.trim(); if (!n || s.gymProfiles.includes(n)) return;
            void saveSettings({ gymProfiles: [...s.gymProfiles, n] }); setNewProfile('');
          }}>Add</button>
        </div>
      </section>

      <section class="section">
        <span class="label">Safety cues</span>
        <div class="list">
          <Toggle label="Safety cues" sub="Rep-cap and RIR 0 flags, breathing reminder, high-strain badges, weight-bump hints" checked={s.safetyCues.enabled} onChange={v => cues({ enabled: v })} />
          {s.safetyCues.enabled && (
            <>
              <Setting label="Rep cap"><NumField kind="reps" class="short" value={s.safetyCues.repCap} onChange={n => n && cues({ repCap: n })} /></Setting>
              <Toggle label="Flag RIR 0" checked={s.safetyCues.flagRirZero} onChange={v => cues({ flagRirZero: v })} />
              <Toggle label="Breathing reminder" checked={s.safetyCues.breathingReminder} onChange={v => cues({ breathingReminder: v })} />
              <Toggle label="Suggest a weight bump" sub="When every set hits the cap" checked={s.safetyCues.suggestWeightBumpWhenAllSetsHitCap} onChange={v => cues({ suggestWeightBumpWhenAllSetsHitCap: v })} />
            </>
          )}
        </div>
      </section>

      <section class="section">
        <span class="label">Targets & units</span>
        <div class="list">
          <Setting label="Calories" sub="kcal per day"><NumField kind="kcal" class="short" value={s.targets.calories} onChange={n => targets({ calories: n })} /></Setting>
          <Setting label="Protein" sub="grams per day"><NumField kind="protein" class="short" value={s.targets.proteinG} onChange={n => targets({ proteinG: n })} /></Setting>
          <Setting label="Water goal" sub="ml per day"><NumField kind="count" class="short" value={s.targets.waterGoalMl} onChange={n => targets({ waterGoalMl: n })} /></Setting>
          <Toggle label="Show water counter" checked={s.showWater} onChange={v => saveSettings({ showWater: v })} />
          <Setting label="Weekly gain alert" sub={`${s.bodyweightUnit} per week`}><NumField kind="count" class="short" value={s.weeklyGainThreshold} onChange={n => saveSettings({ weeklyGainThreshold: n })} /></Setting>
          <Setting label="Weight unit">
            <span class="seg" style={{ width: '120px' }}>
              {(['kg', 'lb'] as const).map(u => <button key={u} class={s.weightUnit === u ? 'on' : ''} onClick={e => { e.preventDefault(); void saveSettings({ weightUnit: u, bodyweightUnit: u }); }}>{u}</button>)}
            </span>
          </Setting>
          <Setting label="Distance unit">
            <span class="seg" style={{ width: '120px' }}>
              {(['km', 'mi'] as const).map(u => <button key={u} class={s.distanceUnit === u ? 'on' : ''} onClick={e => { e.preventDefault(); void saveSettings({ distanceUnit: u }); }}>{u}</button>)}
            </span>
          </Setting>
        </div>
      </section>

      <section class="section">
        <div class="row between">
          <span class="label">Muscle ranges</span>
          <button class="link small" onClick={() => setShowRanges(!showRanges)}>{showRanges ? 'Done' : 'Edit'}</button>
        </div>
        <span class="muted small">Weighted sets per {seed.defaultTargets.windowDays} days. Optional regions never show as gaps.</span>
        {showRanges && (
          <div class="list">
            <div class="range-row muted tiny"><span class="grow">Region</span><span style={{ width: '64px', textAlign: 'center' }}>Min</span><span style={{ width: '64px', textAlign: 'center' }}>Max</span><span style={{ width: '44px', textAlign: 'center' }}>Opt.</span></div>
            {regions.map(r => {
              const [lo, hi] = s.ranges[r.id] ?? [0, 0];
              const opt = s.optionalRegions.includes(r.id);
              const setRange = (v: [number, number]) => saveSettings({ ranges: { ...s.ranges, [r.id]: v } });
              return (
                <div class="range-row" key={r.id}>
                  <span class="small grow">{r.name}</span>
                  <NumField kind="count" class="short" value={lo} ariaLabel={`${r.name} minimum`} onChange={n => n !== null && n <= hi && setRange([n, hi])} />
                  <NumField kind="count" class="short" value={hi} ariaLabel={`${r.name} maximum`} onChange={n => n !== null && n >= lo && setRange([lo, n])} />
                  <span style={{ width: '44px', display: 'flex', justifyContent: 'center' }}>
                    <input class="check" type="checkbox" aria-label={`${r.name} optional`} checked={opt} onChange={() => saveSettings({ optionalRegions: opt ? s.optionalRegions.filter(x => x !== r.id) : [...s.optionalRegions, r.id] })} />
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {showRanges && <button class="btn ghost sm" style={{ alignSelf: 'center' }} onClick={() => confirmDialog('Reset all ranges to defaults?') && saveSettings({ ranges: structuredClone(seed.defaultTargets.ranges), optionalRegions: [...seed.defaultTargets.optionalRegions] })}>Reset to defaults</button>}
      </section>

      <p class="over center small" style={{ padding: '8px 0 16px' }}>Everything stays on this device. No accounts, no tracking.</p>
    </div>
  );
}

/** New-user setup: any AI chat interviews them with this prompt and replies with a config to paste. */
function SetupCard(props: { done: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <section class="setup-card">
      <div class="over" style={{ color: 'var(--accent-hi)' }}>{props.done ? 'Your setup' : 'New here? Start here'}</div>
      <h3>{props.done ? 'Update your setup with AI' : 'Set up with any AI'}</h3>
      {props.done
        ? <div class="dim small">Run the prompt again to change your targets, diet checklist or gyms, then paste the new config. Your workouts and history stay.</div>
        : (
          <ol class="steps dim small">
            <li>Copy the setup prompt.</li>
            <li>Paste it into any AI chat, like ChatGPT, Claude or Gemini, and answer its questions.</li>
            <li>Copy the config it replies with, then tap Paste config.</li>
          </ol>
        )}
      <div class="row gap wrap">
        <button class="btn primary sm" onClick={copyPrompt}>Copy prompt</button>
        <button class="btn outline sm" onClick={openPasteConfig}>Paste config</button>
        <button class="btn ghost sm" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Hide prompt' : 'Show prompt'}</button>
      </div>
      {show && <textarea class="text prompt-text" readOnly rows={12} value={SETUP_PROMPT} aria-label="Setup prompt" />}
      <span class="muted tiny">Your answers go only to the AI you paste the prompt into. This app sends nothing anywhere.</span>
    </section>
  );
}

async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(SETUP_PROMPT);
    toast('Prompt copied. Paste it into any AI chat.');
  } catch {
    // no clipboard access: show it selected so it can be copied by hand
    pushSheet('Setup prompt', () => <PromptText />);
  }
}

function PromptText() {
  return (
    <div class="stack" style={{ gap: '12px' }}>
      <span class="dim small">Select all of this, copy it, and paste it into any AI chat.</span>
      <textarea class="text prompt-text" readOnly rows={16} value={SETUP_PROMPT} aria-label="Setup prompt" ref={el => { if (el) requestAnimationFrame(() => el.select()); }} />
    </div>
  );
}

export function openPasteConfig() {
  const id = pushSheet('Paste config', () => <PasteConfig done={() => closeSheet(id)} />);
}

function PasteConfig(props: { done: () => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const canRead = typeof navigator.clipboard?.readText === 'function';
  const run = async () => {
    try {
      const warnings = await importConfig(extractConfigJson(text));
      props.done();
      toast(warnings.length ? `Imported with ${warnings.length} warning(s)` : 'Config imported');
      if (warnings.length) alert(warnings.join('\n'));
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div class="stack" style={{ gap: '12px' }}>
      <span class="dim small">Paste the config the AI gave you. The whole reply is fine: the app finds the JSON in it. Sections in it replace your current ones; workouts and history stay.</span>
      <textarea class="text prompt-text" rows={10} placeholder='{ "targets": { … } }' aria-label="Config" value={text} onInput={e => { setText((e.target as HTMLTextAreaElement).value); setErr(''); }} />
      {canRead && (
        <button class="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={async () => {
          try { setText(await navigator.clipboard.readText()); setErr(''); } catch { setErr('Could not read the clipboard. Long-press the box above and tap Paste.'); }
        }}>Paste from clipboard</button>
      )}
      {err && <div class="notice warn small" role="alert">{err}</div>}
      <button class="btn primary block" disabled={!text.trim()} onClick={run}>Import config</button>
    </div>
  );
}

function Row(props: { icon: IconName; title: string; sub?: string; badge?: string; onClick: () => void }) {
  return (
    <button class="item" onClick={props.onClick}>
      <Icon name={props.icon} class="accent" />
      <span class="item-main">
        <span class="item-title" style={{ fontSize: '1.08rem' }}>{props.title}</span>
        {props.sub && <span class="muted small">{props.sub}</span>}
      </span>
      {props.badge && <span class="badge accent">{props.badge}</span>}
      <Icon name="chevronRight" size={18} class="chev" />
    </button>
  );
}

function openTemplate(dayType: string) {
  pushSheet('Template', () => <TemplateEditor dayType={dayType} />);
}

function TemplateEditor(props: { dayType: string }) {
  useStore();
  const t = state.templates.get(props.dayType);
  if (!t) return null;
  const name = (id: string) => state.exercises.get(id)?.name ?? id;
  const move = (list: 'main' | 'extras', i: number, d: -1 | 1) => {
    const arr = [...t[list]]; const j = i + d; if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; void saveTemplate({ ...t, [list]: arr });
  };
  const remove = (list: 'main' | 'extras', i: number) => void saveTemplate({ ...t, [list]: t[list].filter((_, k) => k !== i) });
  const section = (list: 'main' | 'extras', title: string, max: number) => (
    <section class="section">
      <div class="row between"><span class="label">{title}</span><span class="muted tiny">{t[list].length} of {max}</span></div>
      <div class="list">
        {t[list].map((id, i) => (
          <div class="item" key={id + i} style={{ gap: '6px' }}>
            <span class="over" style={{ width: '20px' }}>{i + 1}</span>
            <span class="item-main"><span class="item-title" style={{ fontSize: '1.05rem' }}>{name(id)}</span></span>
            <button class="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(list, i, -1)}><Icon name="chevronUp" size={18} class="muted" /></button>
            <button class="icon-btn" aria-label="Move down" disabled={i === t[list].length - 1} onClick={() => move(list, i, 1)}><Icon name="chevronDown" size={18} class="muted" /></button>
            <button class="icon-btn" aria-label="Remove" onClick={() => remove(list, i)}><Icon name="x" size={18} class="muted" /></button>
          </div>
        ))}
      </div>
      {t[list].length < max && (
        <button class="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => openBank({
          mode: 'swap', onPick: ex => {
            if (ex.oneOff) { toast('One-off exercises stay out of templates'); return; }
            void saveTemplate({ ...t, [list]: [...t[list], ex.id] }); toast(`Added ${ex.name}`);
          }
        })}><Icon name="plus" size={16} />Add exercise</button>
      )}
    </section>
  );
  return (
    <div class="stack" style={{ gap: '20px' }}>
      <h2 style={{ margin: 0 }}>{t.name}</h2>
      {section('main', 'Main', 8)}
      {section('extras', 'Suggested extras', 4)}
      <button class="btn ghost sm" style={{ alignSelf: 'center', color: 'var(--muted)' }} onClick={() => confirmDialog('Reset this template to the default?') && resetTemplate(t.id)}>Reset to default</button>
    </div>
  );
}
