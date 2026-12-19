import { useState } from 'preact/hooks';
import { state, useStore, seed, saveTemplate, resetTemplate, renameSplit, editSplit, createDay, usePreset, dayChoices } from '../store';
import { PRESETS, REST, MAX_EXTRAS, MAX_MAIN, type Preset } from '../logic/splits';
import { pushSheet, closeSheet, toast, confirmDialog } from './common';
import { Icon } from './icons';
import { openBank } from './Bank';

const dayName = (id: string) => (id === REST ? 'Rest' : state.templates.get(id)?.name ?? id);

export function openSplitEditor() {
  pushSheet('Your split', () => <SplitEditor />);
}

/** Name the split, put days in order, repeat them, add rest days, or start from a preset. */
function SplitEditor() {
  const st = useStore();
  const sp = st.split;
  const n = sp.days.length, now = ((st.cycle.index % n) + n) % n;
  const [name, setName] = useState(sp.name);
  return (
    <div class="stack" style={{ gap: '22px' }}>
      <label class="stack tight">
        <span class="label">Split name</span>
        <input class="text" value={name} maxLength={60} onInput={e => setName((e.target as HTMLInputElement).value)} onBlur={() => void renameSplit(name)} />
      </label>

      <section class="section">
        <div class="row between"><span class="label">Rotation</span><span class="muted tiny">{n} {n === 1 ? 'day' : 'days'}, then it repeats</span></div>
        <span class="muted small">Days run in this order and start over after the last one. Add a day again to repeat it; editing a day changes it everywhere it appears.</span>
        <div class="list">
          {sp.days.map((d, i) => {
            const t = d === REST ? null : st.templates.get(d);
            return (
              <div class="item" key={`${i}-${d}`} style={{ gap: '6px' }}>
                <span class="over" style={{ width: '22px', color: i === now ? 'var(--accent)' : undefined }}>{i + 1}</span>
                <button class="link-reset item-main" disabled={d === REST} onClick={() => openDayEditor(d)}>
                  <span class="item-title" style={{ fontSize: '1.05rem' }}>{dayName(d)}</span>
                  <span class="muted tiny">{d === REST ? 'Rest day' : `${t?.main.length ?? 0} exercises · tap to edit`}{i === now ? ' · today' : ''}</span>
                </button>
                <button class="icon-btn" aria-label={`Move ${dayName(d)} up`} disabled={i === 0} onClick={() => void editSplit({ op: 'move', from: i, to: i - 1 })}><Icon name="chevronUp" size={18} class="muted" /></button>
                <button class="icon-btn" aria-label={`Move ${dayName(d)} down`} disabled={i === n - 1} onClick={() => void editSplit({ op: 'move', from: i, to: i + 1 })}><Icon name="chevronDown" size={18} class="muted" /></button>
                <button class="icon-btn" aria-label={`Remove ${dayName(d)} from the rotation`} disabled={n === 1} onClick={() => void editSplit({ op: 'remove', at: i })}><Icon name="x" size={18} class="muted" /></button>
              </div>
            );
          })}
        </div>
        <button class="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={openAddDay}><Icon name="plus" size={16} />Add a day</button>
      </section>

      <section class="section">
        <span class="label">Start from a preset</span>
        <span class="muted small">Replaces the rotation above. Your history is kept, and you can edit any day after.</span>
        <div class="list">
          {PRESETS.map(p => <PresetRow key={p.id} preset={p} />)}
          <PresetRow preset={null} />
        </div>
      </section>
    </div>
  );
}

function PresetRow(props: { preset: Preset | null }) {
  const p = props.preset;
  const title = p?.name ?? 'Arnold split';
  const blurb = p?.blurb ?? 'Chest and back, legs, arms and shoulders, cardio, repeated, then rest (the default)';
  return (
    <button class="item" onClick={async () => {
      if (!confirmDialog(`Switch to ${title}? It replaces your current rotation and starts at day 1.`)) return;
      await usePreset(p);
      toast(`Split set to ${title}`);
    }}>
      <span class="item-main">
        <span class="item-title" style={{ fontSize: '1.05rem' }}>{title}</span>
        <span class="muted small">{blurb}</span>
      </span>
      <Icon name="chevronRight" size={18} class="chev" />
    </button>
  );
}

function openAddDay() {
  const id = pushSheet('Add a day', () => <AddDay done={() => closeSheet(id)} />);
}

function AddDay(props: { done: () => void }) {
  useStore();
  const [name, setName] = useState('');
  const repeatable = dayChoices().filter(d => d !== REST);
  const create = async () => {
    const n = name.trim(); if (!n) return;
    const dayId = await createDay(n);
    props.done();
    openDayEditor(dayId);
  };
  return (
    <div class="stack" style={{ gap: '20px' }}>
      <section class="section">
        <span class="label">New day</span>
        <div class="row gap">
          <input class="text grow" placeholder="Name, like Push or Upper" value={name} maxLength={40}
            onInput={e => setName((e.target as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Enter') void create(); }} />
          <button class="btn primary" disabled={!name.trim()} onClick={create}>Create</button>
        </div>
        <span class="muted tiny">Then pick its exercises from the bank.</span>
      </section>
      <section class="section">
        <span class="label">Repeat a day</span>
        <div class="list">
          {repeatable.map(d => (
            <button class="item" key={d} onClick={async () => { await editSplit({ op: 'add', day: d }); props.done(); toast(`Added ${dayName(d)}`); }}>
              <span class="item-main"><span class="item-title" style={{ fontSize: '1.05rem' }}>{dayName(d)}</span></span>
              <Icon name="plus" size={18} class="accent" />
            </button>
          ))}
          <button class="item" onClick={async () => { await editSplit({ op: 'add', day: REST }); props.done(); toast('Added a rest day'); }}>
            <span class="item-main"><span class="item-title" style={{ fontSize: '1.05rem' }}>Rest day</span></span>
            <Icon name="plus" size={18} class="accent" />
          </button>
        </div>
      </section>
    </div>
  );
}

export function openDayEditor(dayType: string) {
  if (dayType === REST) return;
  pushSheet('Day', () => <DayEditor dayType={dayType} />);
}

/** A day's name and exercises: main ones start each workout, extras are offered as suggestions. */
function DayEditor(props: { dayType: string }) {
  useStore();
  const t = state.templates.get(props.dayType);
  const [name, setName] = useState(t?.name ?? '');
  if (!t) return null;
  const exName = (id: string) => state.exercises.get(id)?.name ?? id;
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
            <span class="item-main"><span class="item-title" style={{ fontSize: '1.05rem' }}>{exName(id)}</span></span>
            <button class="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(list, i, -1)}><Icon name="chevronUp" size={18} class="muted" /></button>
            <button class="icon-btn" aria-label="Move down" disabled={i === t[list].length - 1} onClick={() => move(list, i, 1)}><Icon name="chevronDown" size={18} class="muted" /></button>
            <button class="icon-btn" aria-label="Remove" onClick={() => remove(list, i)}><Icon name="x" size={18} class="muted" /></button>
          </div>
        ))}
      </div>
      {t[list].length < max && (
        <button class="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => openBank({
          mode: 'swap', title: `Add to ${t.name}`, onPick: ex => {
            const cur = state.templates.get(t.id) ?? t;
            if (ex.oneOff) { toast('One-off exercises stay out of templates'); return; }
            if (cur.main.includes(ex.id) || cur.extras.includes(ex.id)) { toast(`${ex.name} is already in this day`); return; }
            void saveTemplate({ ...cur, [list]: [...cur[list], ex.id] }); toast(`Added ${ex.name}`);
          }
        })}><Icon name="plus" size={16} />Add exercise</button>
      )}
    </section>
  );
  return (
    <div class="stack" style={{ gap: '20px' }}>
      <label class="stack tight">
        <span class="label">Day name</span>
        <input class="text" value={name} maxLength={40} onInput={e => setName((e.target as HTMLInputElement).value)}
          onBlur={() => { const n = name.trim(); if (n && n !== t.name) void saveTemplate({ ...t, name: n }); }} />
      </label>
      {section('main', 'Main exercises', MAX_MAIN)}
      {section('extras', 'Suggested extras', MAX_EXTRAS)}
      {seed.dayTypes[t.id] && (
        <button class="btn ghost sm" style={{ alignSelf: 'center', color: 'var(--muted)' }} onClick={() => { if (confirmDialog('Reset this day to the default?')) { void resetTemplate(t.id); setName(seed.dayTypes[t.id].name); } }}>Reset to default</button>
      )}
    </div>
  );
}
