import { useState } from 'preact/hooks';
import { useStore, saveSettings, renameGym, setDefaultSets, importConfig, exportBackup, restoreBackup, regions, seed, setCycleIndex } from '../store';
import { openSplitEditor } from './SplitEditor';
import { HistoryCard } from './HistoryImport';
import type { SafetyCues, Settings } from '../types';
import { NumField, Toggle, Setting, pickFile, saveBlob, toast, confirmDialog, pushSheet, closeSheet } from './common';
import { Icon, type IconName } from './icons';
import { openBank, openQuickAdd } from './Bank';
import { openXlsxImport } from './ImportXlsx';
import { fmtDate } from '../logic/dates';
import { GYM_NAME_MAX, cleanGymName, renameIssue } from '../logic/gyms';
import { canKeepAwake } from './wake';
import { SETUP_PROMPT, extractConfigJson } from '../logic/setupPrompt';
import { waterGoal, type WaterDay } from '../logic/water';
import { fmtNum } from '../logic/validate';

const WATER_GOALS: [WaterDay, string, string][] = [
  ['training', 'Goal on training days', 'Glasses. Blank uses the goal for other days.'],
  ['rest', 'Goal on rest days', 'Glasses. Blank uses the goal for other days.'],
  ['default', 'Goal on other days', 'Glasses, for cardio-only days. Blank uses the ml goal.']
];

function openRenameGym(from: string) {
  const id = pushSheet('Rename gym', () => <RenameGym from={from} onDone={() => closeSheet(id)} />);
}

function RenameGym(props: { from: string; onDone: () => void }) {
  const st = useStore();
  const [text, setText] = useState(props.from);
  const [busy, setBusy] = useState(false);
  const to = cleanGymName(text);
  const issue = renameIssue(props.from, to, st.settings.gymProfiles, [...st.sessions.values()]);
  const save = async (e: Event) => {
    e.preventDefault();
    if (busy || issue === 'empty' || issue === 'taken') return;
    if (to === props.from) { props.onDone(); return; }
    if (issue === 'logged' && !confirmDialog(`Past workouts are already logged at "${to}". Combine them with "${props.from}"? This can't be undone.`)) return;
    setBusy(true);
    try {
      const n = await renameGym(props.from, to);
      toast(`Renamed to ${to}${n ? `, ${n} workout${n === 1 ? '' : 's'} updated` : ''}`);
      props.onDone();
    } catch (err) { setBusy(false); alert(`Could not rename: ${(err as Error).message}`); }
  };
  return (
    <form class="stack" onSubmit={save}>
      <label class="field">Name<input class="text" value={text} maxLength={GYM_NAME_MAX} autoComplete="off" onInput={e => setText((e.target as HTMLInputElement).value)} /></label>
      <p class="dim small" style={{ margin: 0 }} role="status">
        {issue === 'taken' ? 'You already have a gym with that name.' : 'Workouts you logged there keep their history under the new name.'}
      </p>
      <button class="btn primary block" type="submit" disabled={busy || issue === 'empty' || issue === 'taken'}>Save</button>
    </form>
  );
}

export function SettingsView() {
  const st = useStore();
  const s = st.settings;
  const [newProfile, setNewProfile] = useState('');
  const [showRanges, setShowRanges] = useState(false);
  const cues = (patch: Partial<SafetyCues>) => saveSettings({ safetyCues: { ...s.safetyCues, ...patch } });
  const targets = (patch: Partial<Settings['targets']>) => saveSettings({ targets: { ...s.targets, ...patch } });
  const water = (patch: Partial<Settings['water']>) => saveSettings({ water: { ...s.water, ...patch } });

  const importCfg = async () => {
    const f = await pickFile('.json,application/json'); if (!f) return;
    try {
      const text = await f.text();
      let raw: unknown;
      try { raw = JSON.parse(text); } catch { throw new Error('That file is not valid JSON. It may be cut off, or have a missing comma or quote.'); }
      const warnings = await importConfig(raw);
      toast(warnings.length ? `Imported with ${warnings.length} warning(s)` : 'Config imported');
      if (warnings.length) alert(warnings.join('\n'));
    } catch (e) { alert(`Could not import this config.\n${(e as Error).message}`); }
  };

  return (
    <div class="view">
      <header>
        <div class="over">Setup, data and preferences</div>
        <h1>Settings</h1>
      </header>

      <SetupCard done={s.configImported} />
      <HistoryCard />

      <section class="section">
        <span class="label">Your data</span>
        <div class="list">
          <Row icon="file" title="Import config file" sub={s.configImported ? 'Imported. Import again to update.' : 'A .json config file, if you already have one'} onClick={importCfg} />
          <Row icon="upload" title="Import .xlsx tracker" sub="Workouts from a spreadsheet laid out like the original tracker" onClick={() => openXlsxImport()} />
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
          <Row icon="dumbbell" title={`Split: ${st.split.name}`} sub={`${st.split.days.map(d => (d === 'rest' ? 'Rest' : st.templates.get(d)?.name ?? d)).join(' · ')}`} onClick={openSplitEditor} />
        </div>
        <Setting label="Today is cycle day">
          <select class="select short" style={{ width: 'auto' }} value={st.cycle.index % st.split.days.length} onChange={e => setCycleIndex(Number((e.target as HTMLSelectElement).value))}>
            {st.split.days.map((d, i) => <option key={i} value={i}>{i + 1} · {d === 'rest' ? 'Rest' : st.templates.get(d)?.name ?? d}</option>)}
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
              <button class="icon-btn" aria-label={`Rename ${p}`} onClick={() => openRenameGym(p)}><Icon name="edit" size={18} class="muted" /></button>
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
          <Toggle label="Diet tracking" sub="The Diet tab: checklist, calories, protein and water" checked={s.trackDiet} onChange={v => saveSettings({ trackDiet: v })} />
          {s.trackDiet && (
            <>
              <Setting label="Calories" sub="kcal per day"><NumField kind="kcal" class="short" value={s.targets.calories} onChange={n => targets({ calories: n })} /></Setting>
              <Setting label="Protein" sub="grams per day"><NumField kind="protein" class="short" value={s.targets.proteinG} onChange={n => targets({ proteinG: n })} /></Setting>
              <Toggle label="Water tracker" sub="Counts glasses in the Diet tab" checked={s.showWater} onChange={v => saveSettings({ showWater: v })} />
              {s.showWater && (
                <>
                  <div id="water-settings"><Setting label="Standard glass size" sub="ml, added with each tap"><NumField kind="glassMl" class="short" value={s.water.glassMl} onChange={n => n && water({ glassMl: n })} /></Setting></div>
                  <Setting label="Water goal" sub="ml per day, used where the goals below are blank"><NumField kind="count" class="short" value={s.targets.waterGoalMl} onChange={n => targets({ waterGoalMl: n })} /></Setting>
                  {WATER_GOALS.map(([k, label, sub]) => (
                    <Setting key={k} label={label} sub={sub}>
                      <NumField kind="glasses" class="short" value={s.water.goalGlasses[k]} placeholder={fmtNum(waterGoal(s.water, k, s.targets.waterGoalMl))}
                        onChange={n => water({ goalGlasses: { ...s.water.goalGlasses, [k]: n } })} />
                    </Setting>
                  ))}
                </>
              )}
            </>
          )}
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
            <li>Paste it into any AI chat, like ChatGPT, Claude or Gemini, and answer its questions. Not sure of a number? Say so and it suggests one. Only here for workouts? It skips the diet part.</li>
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
      {err && <div class="notice warn small" role="alert" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{err}</div>}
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
