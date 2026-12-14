import { useState } from 'preact/hooks';
import { state, useStore, saveSettings, importConfig, exportBackup, restoreBackup, regions, seed, resetTemplate, setCycleIndex, saveTemplate } from '../store';
import type { SafetyCues, Settings } from '../types';
import { NumField, Toggle, pickFile, saveBlob, toast, confirmDialog, pushSheet } from './common';
import { openBank, openQuickAdd } from './Bank';
import { openXlsxImport } from './ImportXlsx';
import { fmtDate } from '../logic/dates';

export function SettingsView() {
  const st = useStore();
  const s = st.settings;
  const [newProfile, setNewProfile] = useState('');
  const [showRanges, setShowRanges] = useState(false);
  const cues = (patch: Partial<SafetyCues>) => saveSettings({ safetyCues: { ...s.safetyCues, ...patch } });
  const targets = (patch: Partial<Settings['targets']>) => saveSettings({ targets: { ...s.targets, ...patch } });

  return (
    <div class="view">
      <h1>Settings</h1>

      <section class="card stack">
        <h3>Setup</h3>
        <div class="muted small">{s.configImported ? 'Config imported ✓' : 'No config imported yet. Your personal targets and checklist stay on this device only.'}</div>
        <button class="btn primary" onClick={async () => {
          const f = await pickFile('.json,application/json'); if (!f) return;
          try {
            const warnings = await importConfig(JSON.parse(await f.text()));
            toast(warnings.length ? `Imported with ${warnings.length} warning(s)` : 'Config imported.');
            if (warnings.length) alert(warnings.join('\n'));
          } catch (e) { alert(`Could not import config: ${(e as Error).message}`); }
        }}>Import config (my-config.json)</button>
        <button class="btn" onClick={() => openXlsxImport()}>Import workouts (.xlsx)</button>
      </section>

      <section class="card stack">
        <h3>Backup</h3>
        <div class="muted small">
          Last backup: {st.lastBackupAt ? fmtDate(st.lastBackupAt.slice(0, 10)) : 'never'} ·
          Storage: {st.persisted === null ? 'unknown' : st.persisted ? 'persistent' : 'may be cleared by the browser'}
        </div>
        <button class="btn primary" onClick={async () => {
          const blob = await exportBackup();
          await saveBlob(blob, `gym-tracker-backup-${st.today}.json`);
        }}>Export everything (JSON)</button>
        <button class="btn" onClick={async () => {
          const f = await pickFile('.json,application/json'); if (!f) return;
          if (!confirmDialog('Restoring replaces ALL data on this device with the backup. Continue?')) return;
          try { await restoreBackup(JSON.parse(await f.text())); toast('Backup restored.'); }
          catch (e) { alert(`Restore failed: ${(e as Error).message}`); }
        }}>Restore from backup</button>
      </section>

      <section class="card stack">
        <h3>Gym profiles</h3>
        <div class="muted small">History and prefills compare only within a profile.</div>
        {s.gymProfiles.map(p => (
          <div class="list-row" key={p}>
            <label class="row gap"><input type="radio" name="profile" checked={s.activeProfile === p} onChange={() => saveSettings({ activeProfile: p })} /> {p}</label>
            {s.gymProfiles.length > 1 && (
              <button class="icon-btn" aria-label={`Remove ${p}`} onClick={() => {
                if (!confirmDialog(`Remove profile "${p}"? Sessions keep their label.`)) return;
                const left = s.gymProfiles.filter(x => x !== p);
                void saveSettings({ gymProfiles: left, activeProfile: s.activeProfile === p ? left[0] : s.activeProfile });
              }}>✕</button>
            )}
          </div>
        ))}
        <div class="row gap">
          <input class="text grow" placeholder="New profile name" value={newProfile} onInput={e => setNewProfile((e.target as HTMLInputElement).value)} />
          <button class="btn" onClick={() => {
            const n = newProfile.trim(); if (!n || s.gymProfiles.includes(n)) return;
            void saveSettings({ gymProfiles: [...s.gymProfiles, n] }); setNewProfile('');
          }}>Add</button>
        </div>
      </section>

      <section class="card stack">
        <h3>Safety cues</h3>
        <Toggle label="Safety cues" sub="Rep-cap and RIR 0 flags, breathing reminder, high-strain badges, weight-bump hints." checked={s.safetyCues.enabled} onChange={v => cues({ enabled: v })} />
        {s.safetyCues.enabled && (
          <>
            <label class="toggle-row"><span>Rep cap</span><NumField kind="reps" class="short" value={s.safetyCues.repCap} onChange={n => n && cues({ repCap: n })} /></label>
            <Toggle label="Flag RIR 0" checked={s.safetyCues.flagRirZero} onChange={v => cues({ flagRirZero: v })} />
            <Toggle label="Breathing reminder" checked={s.safetyCues.breathingReminder} onChange={v => cues({ breathingReminder: v })} />
            <Toggle label="Suggest weight bump when all sets hit the cap" checked={s.safetyCues.suggestWeightBumpWhenAllSetsHitCap} onChange={v => cues({ suggestWeightBumpWhenAllSetsHitCap: v })} />
          </>
        )}
      </section>

      <section class="card stack">
        <h3>Targets & units</h3>
        <label class="toggle-row"><span>Calories / day</span><NumField kind="kcal" class="short" value={s.targets.calories} onChange={n => targets({ calories: n })} /></label>
        <label class="toggle-row"><span>Protein g / day</span><NumField kind="protein" class="short" value={s.targets.proteinG} onChange={n => targets({ proteinG: n })} /></label>
        <label class="toggle-row"><span>Water goal ml</span><NumField kind="count" class="short" value={s.targets.waterGoalMl} onChange={n => targets({ waterGoalMl: n })} /></label>
        <Toggle label="Show water counter" checked={s.showWater} onChange={v => saveSettings({ showWater: v })} />
        <label class="toggle-row"><span>Weekly gain alert ({s.bodyweightUnit}/wk)</span><NumField kind="count" class="short" value={s.weeklyGainThreshold} onChange={n => saveSettings({ weeklyGainThreshold: n })} /></label>
        <label class="toggle-row"><span>Weight unit</span>
          <select class="select short" value={s.weightUnit} onChange={e => { const u = (e.target as HTMLSelectElement).value as 'lb' | 'kg'; void saveSettings({ weightUnit: u, bodyweightUnit: u }); }}>
            <option value="lb">lb</option><option value="kg">kg</option>
          </select>
        </label>
        <label class="toggle-row"><span>Distance unit</span>
          <select class="select short" value={s.distanceUnit} onChange={e => saveSettings({ distanceUnit: (e.target as HTMLSelectElement).value as 'km' | 'mi' })}>
            <option value="km">km</option><option value="mi">mi</option>
          </select>
        </label>
        <label class="toggle-row"><span>Rest timer (seconds)</span><NumField kind="count" class="short" value={s.restSeconds} onChange={n => n && saveSettings({ restSeconds: Math.round(n) })} /></label>
      </section>

      <section class="card stack">
        <h3>Cycle & templates</h3>
        <label class="toggle-row"><span>Current cycle day</span>
          <select class="select short" value={st.cycle.index % seed.cycle.length} onChange={e => setCycleIndex(Number((e.target as HTMLSelectElement).value))}>
            {seed.cycle.map((d, i) => <option key={i} value={i}>{i + 1}. {st.templates.get(d)?.name ?? d}</option>)}
          </select>
        </label>
        {Object.keys(seed.dayTypes).filter(d => d !== 'rest').map(d => (
          <button class="list-row" key={d} onClick={() => openTemplate(d)}>
            <span>{st.templates.get(d)?.name ?? d}</span><span class="muted small">{st.templates.get(d)?.main.length ?? 0} main · {st.templates.get(d)?.extras.length ?? 0} extras ›</span>
          </button>
        ))}
        <div class="row gap">
          <button class="btn grow" onClick={() => openBank({ mode: 'browse' })}>Exercise bank</button>
          <button class="btn grow" onClick={() => openQuickAdd()}>New custom exercise</button>
        </div>
      </section>

      <section class="card stack">
        <div class="row between">
          <h3>Muscle ranges (weighted sets / {seed.defaultTargets.windowDays} days)</h3>
          <button class="link" onClick={() => setShowRanges(!showRanges)}>{showRanges ? 'Hide' : 'Edit'}</button>
        </div>
        {showRanges && regions.map(r => {
          const [lo, hi] = s.ranges[r.id] ?? [0, 0];
          const opt = s.optionalRegions.includes(r.id);
          const setRange = (v: [number, number]) => saveSettings({ ranges: { ...s.ranges, [r.id]: v } });
          return (
            <div class="range-row" key={r.id}>
              <span class="small grow">{r.name}</span>
              <NumField kind="count" class="short" value={lo} ariaLabel={`${r.name} minimum`} onChange={n => n !== null && n <= hi && setRange([n, hi])} />
              <NumField kind="count" class="short" value={hi} ariaLabel={`${r.name} maximum`} onChange={n => n !== null && n >= lo && setRange([lo, n])} />
              <label class="small"><input type="checkbox" checked={opt} onChange={() => saveSettings({ optionalRegions: opt ? s.optionalRegions.filter(x => x !== r.id) : [...s.optionalRegions, r.id] })} /> opt</label>
            </div>
          );
        })}
        {showRanges && <button class="btn ghost" onClick={() => confirmDialog('Reset all ranges to defaults?') && saveSettings({ ranges: structuredClone(seed.defaultTargets.ranges), optionalRegions: [...seed.defaultTargets.optionalRegions] })}>Reset to defaults</button>}
      </section>

      <p class="muted small center">All data stays on this device. No accounts, no tracking.</p>
    </div>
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
    <div>
      <h3>{title} ({t[list].length}/{max})</h3>
      {t[list].map((id, i) => (
        <div class="list-row" key={id + i}>
          <span>{i + 1}. {name(id)}</span>
          <span class="row">
            <button class="icon-btn" aria-label="Move up" onClick={() => move(list, i, -1)}>↑</button>
            <button class="icon-btn" aria-label="Move down" onClick={() => move(list, i, 1)}>↓</button>
            <button class="icon-btn" aria-label="Remove" onClick={() => remove(list, i)}>✕</button>
          </span>
        </div>
      ))}
      {t[list].length < max && (
        <button class="btn ghost small-btn" onClick={() => openBank({
          mode: 'swap', onPick: ex => {
            if (ex.oneOff) { toast('One-off exercises stay out of templates.'); return; }
            void saveTemplate({ ...t, [list]: [...t[list], ex.id] }); toast(`Added ${ex.name}`);
          }
        })}>+ Add</button>
      )}
    </div>
  );
  return (
    <div class="stack">
      <h2>{t.name}</h2>
      {section('main', 'Main slots', 8)}
      {section('extras', 'Suggested extras', 4)}
      <button class="btn ghost" onClick={() => confirmDialog('Reset this template to the default?') && resetTemplate(t.id)}>Reset to default</button>
    </div>
  );
}
