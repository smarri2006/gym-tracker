import { useState } from 'preact/hooks';
import type { Exercise, Strain, Tracking } from '../types';
import { state, regions, regionById, saveExercise, toggleFavorite, bankList } from '../store';
import { MuscleMap, highlightFill } from './MuscleMap';
import { pushSheet, closeSheet, toast } from './common';
import { addToSession, summarize } from './Today';
import { fmtDate } from '../logic/dates';
import { workingSets } from '../logic/sets';

export interface BankOpts {
  mode: 'browse' | 'add' | 'swap';
  region?: string | null;
  excludeId?: string;
  onPick?: (ex: Exercise) => void;
}

export function openBank(opts: BankOpts) {
  const title = opts.mode === 'swap' ? 'Swap: pick a replacement' : 'Exercise bank';
  pushSheet(title, () => <BankList {...opts} />);
}

const EQUIPMENT = ['machine', 'cable', 'dumbbell', 'barbell', 'ez_bar', 'bodyweight', 'cardio'];

export function BankList(opts: BankOpts) {
  const [q, setQ] = useState('');
  const [region, setRegion] = useState<string>(opts.region ?? '');
  const [equip, setEquip] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [limit, setLimit] = useState(25);

  const ql = q.trim().toLowerCase();
  const list = bankList()
    .filter(e => e.id !== opts.excludeId)
    .filter(e => !ql || e.name.toLowerCase().includes(ql) || e.group.includes(ql))
    .filter(e => !region || (e.muscles[region] ?? 0) > 0)
    .filter(e => !equip || e.equipment === equip)
    .filter(e => !favOnly || e.favorite)
    .sort((a, b) =>
      (region ? (b.muscles[region] ?? 0) - (a.muscles[region] ?? 0) : 0) ||
      Number(!!b.favorite) - Number(!!a.favorite) || a.name.localeCompare(b.name));

  const groups = [...new Set(regions.map(r => r.group))];

  return (
    <div class="stack">
      <input class="text" type="search" placeholder="Search exercises" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
      <div class="row gap wrap">
        <select class="select" value={region} onChange={e => setRegion((e.target as HTMLSelectElement).value)} aria-label="Filter by muscle">
          <option value="">All muscles</option>
          {groups.map(g => (
            <optgroup key={g} label={g}>
              {regions.filter(r => r.group === g).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </optgroup>
          ))}
        </select>
        <select class="select" value={equip} onChange={e => setEquip((e.target as HTMLSelectElement).value)} aria-label="Filter by equipment">
          <option value="">All equipment</option>
          {EQUIPMENT.map(x => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}
        </select>
        <button class={`chip ${favOnly ? 'on' : ''}`} aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}>★ Favorites</button>
      </div>
      {list.length === 0 && <div class="empty">No exercises match.</div>}
      {list.slice(0, limit).map(ex => (
        <div class="card bank-item" key={ex.id}>
          <button class="bank-map" onClick={() => openExerciseDetail(ex.id)} aria-label={`Details for ${ex.name}`}>
            <MuscleMap small labels={false} fillFor={highlightFill(ex.muscles)} />
          </button>
          <div class="bank-info">
            <div class="row between">
              <button class="link name" onClick={() => openExerciseDetail(ex.id)}>{ex.name}</button>
              <button class={`star ${ex.favorite ? 'on' : ''}`} aria-label={ex.favorite ? 'Unfavorite' : 'Favorite'} aria-pressed={!!ex.favorite} onClick={() => toggleFavorite(ex.id)}>★</button>
            </div>
            <div class="muted small">
              {ex.equipment.replace('_', ' ')}
              {region && ex.muscles[region] ? ` · ${ex.muscles[region] >= 1 ? 'primary' : 'secondary'}` : ''}
              {ex.custom && ' · custom'}{ex.oneOff && ' · one-off'}
            </div>
            <div class="small tip">{ex.tip}</div>
            {opts.mode === 'swap'
              ? <button class="btn primary small-btn" onClick={() => opts.onPick?.(ex)}>Choose</button>
              : <button class="btn small-btn" onClick={() => addToSession(ex, true)}>Add to today</button>}
          </div>
        </div>
      ))}
      {list.length > limit && <button class="btn ghost" onClick={() => setLimit(limit + 25)}>Show more ({list.length - limit})</button>}
    </div>
  );
}

export function openExerciseDetail(id: string) {
  pushSheet(state.exercises.get(id)?.name ?? 'Exercise', () => {
    const ex = state.exercises.get(id);
    if (!ex) return null;
    const prim = Object.entries(ex.muscles).filter(([, w]) => w >= 1).map(([r]) => regionById.get(r)?.name ?? r);
    const sec = Object.entries(ex.muscles).filter(([, w]) => w > 0 && w < 1).map(([r]) => regionById.get(r)?.name ?? r);
    const history = [...state.sessions.values()]
      .flatMap(s => s.entries.filter(e => e.exerciseId === id && (workingSets(e, ex).length || e.cardio?.done)).map(e => ({ s, e })))
      .sort((a, b) => (a.s.date < b.s.date ? 1 : -1)).slice(0, 6);
    return (
      <div class="stack">
        <MuscleMap fillFor={highlightFill(ex.muscles)} />
        <div class="legend"><span class="sw accent" /> primary <span class="sw accent half" /> secondary</div>
        {prim.length > 0 && <div><b>Primary:</b> {prim.join(', ')}</div>}
        {sec.length > 0 && <div><b>Secondary:</b> {sec.join(', ')}</div>}
        <div class="card tip-card">{ex.tip || 'No tip yet.'}</div>
        <div class="muted small">{ex.equipment.replace('_', ' ')} · {ex.tracking.replace('_', ' ')} · strain: {ex.strain}</div>
        {history.length > 0 && (
          <div>
            <h3>Recent</h3>
            {history.map(({ s, e }) => <div key={e.uid} class="small">{fmtDate(s.date)} · {s.profile}{e.variant ? ` · ${e.variant}` : ''}: {summarize(e, ex)}</div>)}
          </div>
        )}
        <div class="row gap">
          <button class="btn primary grow" onClick={() => addToSession(ex, true)}>Add to today</button>
          <button class={`btn ${ex.favorite ? 'on' : ''}`} onClick={() => toggleFavorite(ex.id)}>{ex.favorite ? '★ Favorite' : '☆ Favorite'}</button>
        </div>
        {ex.custom && <button class="btn ghost" onClick={() => openQuickAdd(ex)}>Edit custom exercise</button>}
      </div>
    );
  });
}

export function openQuickAdd(existing?: Exercise, onSaved?: (ex: Exercise) => void) {
  const isEdit = !!existing && state.exercises.has(existing.id);
  const id = pushSheet(isEdit ? 'Edit exercise' : 'New custom exercise', () => (
    <QuickAdd existing={existing} isEdit={isEdit} onSaved={onSaved} onDone={() => closeSheet(id)} />
  ));
}

function slug(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }

function QuickAdd(props: { existing?: Exercise; isEdit: boolean; onSaved?: (ex: Exercise) => void; onDone: () => void }) {
  const ex = props.existing;
  const [name, setName] = useState(ex?.name ?? '');
  const [equipment, setEquipment] = useState(ex?.equipment ?? 'machine');
  const [tracking, setTracking] = useState<Tracking>(ex?.tracking ?? 'weight_reps');
  const [strain, setStrain] = useState<Strain>(ex?.strain ?? 'low');
  const [muscles, setMuscles] = useState<Record<string, number>>(ex?.muscles ?? {});
  const [oneOff, setOneOff] = useState(ex?.oneOff ?? false);
  const [tip, setTip] = useState(ex?.tip ?? '');
  const [sel, setSel] = useState<string | null>(null);

  const tap = (r: string) => {
    const cur = muscles[r] ?? 0;
    const next = cur === 0 ? 1 : cur >= 1 ? 0.5 : 0;
    const m = { ...muscles }; if (next) m[r] = next; else delete m[r];
    setMuscles(m); setSel(r);
  };

  const save = async (addToday: boolean) => {
    const n = name.trim();
    if (!n) { toast('Name is required.'); return; }
    if (tracking !== 'duration_distance' && Object.keys(muscles).length === 0) { toast('Tap at least one muscle region.'); return; }
    let newId = ex?.id ?? `custom_${slug(n)}`;
    if (!ex) { let k = 2; while (state.exercises.has(newId)) newId = `custom_${slug(n)}_${k++}`; }
    const out: Exercise = {
      id: newId, name: n, group: ex?.group ?? 'custom', equipment, tracking, strain,
      muscles: tracking === 'duration_distance' ? {} : muscles, tip: tip.trim(), custom: true, oneOff, userEdited: true, favorite: ex?.favorite
    };
    await saveExercise(out);
    props.onSaved?.(out);
    if (addToday) addToSession(out, true); else toast('Saved.');
    props.onDone();
  };

  return (
    <div class="stack">
      <label>Name<input class="text" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} /></label>
      <div class="grid2">
        <label>Equipment
          <select class="select" value={equipment} onChange={e => setEquipment((e.target as HTMLSelectElement).value)}>
            {EQUIPMENT.map(x => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}
          </select>
        </label>
        <label>Tracking
          <select class="select" value={tracking} onChange={e => setTracking((e.target as HTMLSelectElement).value as Tracking)}>
            <option value="weight_reps">Weight × reps</option>
            <option value="bodyweight_reps">Bodyweight reps</option>
            <option value="assisted_reps">Assisted reps</option>
            <option value="duration_distance">Duration / distance</option>
          </select>
        </label>
        <label>Strain
          <select class="select" value={strain} onChange={e => setStrain((e.target as HTMLSelectElement).value as Strain)}>
            <option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option>
          </select>
        </label>
      </div>
      {tracking !== 'duration_distance' && (
        <>
          <div class="muted small">Tap regions: once = primary (1.0), twice = secondary (0.5), three times = clear.</div>
          <MuscleMap fillFor={highlightFill(muscles)} onRegion={tap} selected={sel} />
          <div class="small">
            {Object.entries(muscles).map(([r, w]) => <span class="tag" key={r}>{regionById.get(r)?.name ?? r} {w}</span>)}
          </div>
        </>
      )}
      <label>Form tip (optional)<input class="text" value={tip} onInput={e => setTip((e.target as HTMLInputElement).value)} /></label>
      <label class="toggle-row"><span>One-off<small class="muted block">Kept out of templates; still counts in weekly totals and history.</small></span>
        <input type="checkbox" checked={oneOff} onChange={e => setOneOff((e.target as HTMLInputElement).checked)} />
      </label>
      <div class="row gap">
        {!ex && <button class="btn primary grow" onClick={() => save(true)}>Save & add to today</button>}
        <button class={`btn grow ${ex ? 'primary' : ''}`} onClick={() => save(false)}>Save</button>
      </div>
    </div>
  );
}
