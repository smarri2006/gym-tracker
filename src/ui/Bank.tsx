import { useState } from 'preact/hooks';
import type { Exercise, SidesMode, Strain, Tracking } from '../types';
import { state, regions, regionById, saveExercise, toggleFavorite, bankList, sidesFor } from '../store';
import { FormAnimation } from './FormAnimation';
import { motionFor } from '../logic/formMotions';
import { MuscleMap, highlightFill } from './MuscleMap';
import { pushSheet, closeSheet, toast } from './common';
import { addToSession, summarize } from './Today';
import { fmtDate } from '../logic/dates';
import { workingSets } from '../logic/sets';
import { sideLabel } from '../logic/sides';
import { ExerciseSettings, LastingNote, SidesSelect } from './ExercisePrefs';
import { Icon } from './icons';
import { Toggle } from './common';

export interface BankOpts {
  mode: 'browse' | 'add' | 'swap';
  region?: string | null;
  excludeId?: string;
  /** Past workout to add to. Defaults to today's. */
  date?: string;
  onPick?: (ex: Exercise) => void;
  /** Sheet title in swap mode. */
  title?: string;
}

export function openBank(opts: BankOpts) {
  const title = opts.mode === 'swap' ? opts.title ?? 'Pick a replacement' : 'Exercise bank';
  pushSheet(title, () => <BankList {...opts} />);
}

const EQUIPMENT = ['machine', 'cable', 'dumbbell', 'barbell', 'ez_bar', 'bodyweight', 'cardio'];

const searchText = (s: string) => s.toLowerCase().replace(/[^a-z0-9°]+/g, ' ');

export function BankList(opts: BankOpts) {
  const [q, setQ] = useState('');
  const [region, setRegion] = useState<string>(opts.region ?? '');
  const [equip, setEquip] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [limit, setLimit] = useState(25);

  // every word has to match, in any order: "machine lateral raise" finds "Lateral Raise (Machine)"
  const words = searchText(q).split(' ').filter(Boolean);
  const list = bankList()
    .filter(e => e.id !== opts.excludeId)
    .filter(e => { const t = searchText(`${e.name} ${e.group} ${e.equipment}`); return words.every(w => t.includes(w)); })
    .filter(e => !region || (e.muscles[region] ?? 0) > 0)
    .filter(e => !equip || e.equipment === equip)
    .filter(e => !favOnly || e.favorite)
    .sort((a, b) =>
      (region ? (b.muscles[region] ?? 0) - (a.muscles[region] ?? 0) : 0) ||
      Number(!!b.favorite) - Number(!!a.favorite) || a.name.localeCompare(b.name));

  const groups = [...new Set(regions.map(r => r.group))];

  return (
    <div class="stack">
      <div class="search">
        <Icon name="search" size={18} />
        <input class="text" type="search" placeholder="Search exercises" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
      </div>
      <div class="row gap">
        <select class="select grow" value={region} onChange={e => setRegion((e.target as HTMLSelectElement).value)} aria-label="Filter by muscle">
          <option value="">All muscles</option>
          {groups.map(g => (
            <optgroup key={g} label={g[0].toUpperCase() + g.slice(1)}>
              {regions.filter(r => r.group === g).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </optgroup>
          ))}
        </select>
        <select class="select grow" value={equip} onChange={e => setEquip((e.target as HTMLSelectElement).value)} aria-label="Filter by equipment">
          <option value="">All equipment</option>
          {EQUIPMENT.map(x => <option key={x} value={x}>{label(x)}</option>)}
        </select>
      </div>
      <div class="row between">
        <span class="label">{list.length} exercises</span>
        <button class={`pill ${favOnly ? 'on' : ''}`} aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}><Icon name="star" size={14} fill={favOnly} />Favorites</button>
      </div>
      <div>
        {list.length === 0 && <div class="empty">No exercises match.</div>}
        {list.slice(0, limit).map(ex => (
          <div class="bank-item" key={ex.id}>
            <button class="bank-thumb" onClick={() => openExerciseDetail(ex.id, opts.date)} aria-label={`Details for ${ex.name}`}>
              <MuscleMap small labels={false} fillFor={highlightFill(ex.muscles)} />
            </button>
            <button class="bank-info" onClick={() => openExerciseDetail(ex.id, opts.date)}>
              <span class="over small">
                {label(ex.equipment)}
                {region && ex.muscles[region] ? ` · ${ex.muscles[region] >= 1 ? 'primary' : 'secondary'}` : ''}
                {ex.custom ? ' · custom' : ''}{ex.oneOff ? ' · one-off' : ''}
              </span>
              <span class="item-title">{ex.name}</span>
              <span class="muted tiny clamp2">{ex.tip}</span>
            </button>
            <div class="bank-actions">
              {opts.mode === 'swap'
                ? <button class="btn primary sm" onClick={() => opts.onPick?.(ex)}>Choose</button>
                : <button class="add-btn" aria-label={`Add ${ex.name} to ${opts.date && opts.date !== state.today ? 'this workout' : 'today'}`} onClick={() => addToSession(ex, true, opts.date)}><Icon name="plus" size={20} /></button>}
              <button class={`icon-btn star ${ex.favorite ? 'on' : ''}`} aria-label={ex.favorite ? 'Unfavorite' : 'Favorite'} aria-pressed={!!ex.favorite} onClick={() => toggleFavorite(ex.id)}>
                <Icon name="star" size={18} fill={!!ex.favorite} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {list.length > limit && <button class="btn outline" onClick={() => setLimit(limit + 25)}>Show more ({list.length - limit})</button>}
    </div>
  );
}

function label(x: string) { const t = x.replace('_', ' '); return t[0].toUpperCase() + t.slice(1); }

/** `date` is the workout the Add button adds to; defaults to today's. */
export function openExerciseDetail(id: string, date?: string) {
  pushSheet(state.exercises.get(id)?.name ?? 'Exercise', () => {
    const ex = state.exercises.get(id);
    if (!ex) return null;
    const motion = motionFor(ex);
    const prim = Object.entries(ex.muscles).filter(([, w]) => w >= 1).map(([r]) => regionById.get(r)?.name ?? r);
    const sec = Object.entries(ex.muscles).filter(([, w]) => w > 0 && w < 1).map(([r]) => regionById.get(r)?.name ?? r);
    const history = [...state.sessions.values()]
      .flatMap(s => s.entries.filter(e => e.exerciseId === id && (workingSets(e, ex).length || e.cardio?.done)).map(e => ({ s, e })))
      .sort((a, b) => (a.s.date < b.s.date ? 1 : -1)).slice(0, 6);
    return (
      <div class="stack" style={{ gap: '18px' }}>
        <div class="row gap wrap">
          <span class="badge">{label(ex.equipment)}</span>
          {ex.tracking === 'assisted_reps' && <span class="badge">Assisted</span>}
          <span class={`badge ${ex.strain === 'high' ? 'accent' : ''}`}>{label(ex.strain)} strain</span>
        </div>
        {motion && <FormAnimation motion={motion} label={ex.name} />}
        {Object.keys(ex.muscles).length > 0 && (
          <div class="stack tight">
            <MuscleMap fillFor={highlightFill(ex.muscles)} />
            <div class="legend"><span><i class="sw in" />Primary</span><span><i class="sw soft" />Secondary</span></div>
          </div>
        )}
        <blockquote class="tip-quote">{ex.tip || 'No form tip yet.'}</blockquote>
        {prim.length > 0 && <div class="stack tight"><span class="label">Primary</span><span class="dim">{prim.join(', ')}</span></div>}
        {sec.length > 0 && <div class="stack tight"><span class="label">Secondary</span><span class="dim">{sec.join(', ')}</span></div>}
        {history.length > 0 && (
          <div class="stack tight">
            <span class="label">Recent</span>
            <div class="list">
              {history.map(({ s, e }) => (
                <div class="item" key={e.uid} style={{ minHeight: '48px' }}>
                  <span class="item-main"><span class="over small">{fmtDate(s.date)} · {[s.profile, sideLabel(e, sidesFor(id)), e.variant].filter(Boolean).join(' · ')}</span></span>
                  <span class="item-side num" style={{ color: 'var(--text-2)' }}>{summarize(e, ex)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div class="row gap">
          <button class="btn primary grow" onClick={() => addToSession(ex, true, date)}><Icon name="plus" size={18} />{date && date !== state.today ? 'Add to this workout' : 'Add to today'}</button>
          <button class={`icon-btn filled star ${ex.favorite ? 'on' : ''}`} style={{ width: '48px', height: '48px' }} aria-label={ex.favorite ? 'Unfavorite' : 'Favorite'} onClick={() => toggleFavorite(ex.id)}>
            <Icon name="star" fill={!!ex.favorite} />
          </button>
        </div>
        <section class="section">
          <span class="label">Your notes and settings</span>
          <LastingNote id={id} />
          <ExerciseSettings id={id} />
        </section>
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
  const [sides, setSides] = useState<SidesMode>(ex?.sides ?? 'both');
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
    if (!n) { toast('Give it a name'); return; }
    if (tracking !== 'duration_distance' && Object.keys(muscles).length === 0) { toast('Tap at least one muscle'); return; }
    let newId = ex?.id ?? `custom_${slug(n)}`;
    if (!ex) { let k = 2; while (state.exercises.has(newId)) newId = `custom_${slug(n)}_${k++}`; }
    const out: Exercise = {
      id: newId, name: n, group: ex?.group ?? 'custom', equipment, tracking, strain, sides,
      muscles: tracking === 'duration_distance' ? {} : muscles, tip: tip.trim(), custom: true, oneOff, userEdited: true, favorite: ex?.favorite
    };
    await saveExercise(out);
    props.onSaved?.(out);
    if (addToday) addToSession(out, true); else toast('Saved');
    props.onDone();
  };

  return (
    <div class="stack" style={{ gap: '16px' }}>
      <label class="field">Name<input class="text" value={name} placeholder="e.g. Cable Y-Raise" onInput={e => setName((e.target as HTMLInputElement).value)} /></label>
      <div class="grid2">
        <label class="field">Equipment
          <select class="select" value={equipment} onChange={e => setEquipment((e.target as HTMLSelectElement).value)}>
            {EQUIPMENT.map(x => <option key={x} value={x}>{label(x)}</option>)}
          </select>
        </label>
        <label class="field">Tracking
          <select class="select" value={tracking} onChange={e => setTracking((e.target as HTMLSelectElement).value as Tracking)}>
            <option value="weight_reps">Weight × reps</option>
            <option value="bodyweight_reps">Bodyweight reps</option>
            <option value="assisted_reps">Assisted reps</option>
            <option value="duration_distance">Duration / distance</option>
          </select>
        </label>
        <label class="field">Strain
          <select class="select" value={strain} onChange={e => setStrain((e.target as HTMLSelectElement).value as Strain)}>
            <option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option>
          </select>
        </label>
      </div>
      {tracking !== 'duration_distance' && (
        <label class="field">How you do it<SidesSelect value={sides} onChange={setSides} /></label>
      )}
      {tracking !== 'duration_distance' && (
        <div class="stack tight">
          <span class="label">Muscles worked</span>
          <span class="muted small">Tap once for primary, twice for secondary, again to clear.</span>
          <MuscleMap fillFor={highlightFill(muscles)} onRegion={tap} selected={sel} />
          <div class="legend"><span><i class="sw in" />Primary</span><span><i class="sw soft" />Secondary</span></div>
          <div class="row wrap">
            {Object.entries(muscles).map(([r, w]) => <span class="tag" key={r}>{regionById.get(r)?.name ?? r} · {w >= 1 ? 'primary' : 'secondary'}</span>)}
          </div>
        </div>
      )}
      <label class="field">Form tip (optional)<input class="text" value={tip} onInput={e => setTip((e.target as HTMLInputElement).value)} /></label>
      <Toggle label="One-off" sub="Kept out of templates; still counts toward weekly totals and history." checked={oneOff} onChange={setOneOff} />
      <div class="row gap">
        {!ex && <button class="btn primary grow" onClick={() => save(true)}>Save & add to today</button>}
        <button class={`btn grow ${ex ? 'primary' : 'outline'}`} onClick={() => save(false)}>Save</button>
      </div>
    </div>
  );
}
