import { useState } from 'preact/hooks';
import type { Entry, Exercise, Session, SidesMode } from '../types';
import { prefsFor, savePrefs, saveExercise, saveSession, seed, sidesFor, state, useStore } from '../store';
import { NumField, Setting, pushSheet } from './common';

const PRESETS = [60, 90, 120, 180, 240];

export function fmtRest(sec: number): string { return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`; }
export function restFor(id: string): number { return prefsFor(id).restSeconds ?? state.settings.restSeconds; }

function saveSides(ex: Exercise, sides: SidesMode) {
  if (ex.custom) return saveExercise({ ...ex, sides });
  const bankDefault = seed.exercises.find(e => e.id === ex.id)?.sides ?? 'both';
  return savePrefs(ex.id, { sides: sides === bankDefault ? undefined : sides });
}

/** Rest time and one-side logging for one exercise. */
export function ExerciseSettings(props: { id: string }) {
  useStore();
  const ex = state.exercises.get(props.id);
  if (!ex || ex.tracking === 'duration_distance') return null;
  const own = prefsFor(ex.id).restSeconds;
  return (
    <div class="stack">
      <div class="stack tight">
        <Setting label="Rest time" sub={`Seconds. Your default is ${fmtRest(state.settings.restSeconds)}.`}>
          <NumField kind="count" class="short" ariaLabel={`Rest seconds for ${ex.name}`} value={own ?? null} placeholder={String(state.settings.restSeconds)}
            onChange={n => { if (n === null || n >= 5) void savePrefs(ex.id, { restSeconds: n === null ? undefined : Math.round(n) }); }} />
        </Setting>
        <div class="row gap wrap">
          <button class={`pill ${own === undefined ? 'on' : ''}`} onClick={() => savePrefs(ex.id, { restSeconds: undefined })}>Default</button>
          {PRESETS.map(p => <button key={p} class={`pill ${own === p ? 'on' : ''}`} onClick={() => savePrefs(ex.id, { restSeconds: p })}>{fmtRest(p)}</button>)}
        </div>
      </div>
      <label class="field">How you do it
        <SidesSelect value={sidesFor(ex.id)} onChange={v => void saveSides(ex, v)} />
      </label>
    </div>
  );
}

export function SidesSelect(props: { value: SidesMode; onChange: (v: SidesMode) => void }) {
  return (
    <select class="select" value={props.value} onChange={e => props.onChange((e.target as HTMLSelectElement).value as SidesMode)}>
      <option value="both">Always both sides together</option>
      <option value="either">Either way, choose when logging</option>
      <option value="single">Always one side at a time</option>
    </select>
  );
}

function NoteField(props: { label: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(props.value);
  return (
    <label class="field">{props.label}
      <textarea class="text" rows={3} value={text} placeholder={props.placeholder}
        onInput={e => { const v = (e.target as HTMLTextAreaElement).value; setText(v); props.onChange(v.trim()); }} />
    </label>
  );
}

/** The note that stays with the exercise. Saves as you type. */
export function LastingNote(props: { id: string }) {
  return <NoteField label="Every time" placeholder="e.g. seat 4, narrow grip" value={prefsFor(props.id).note ?? ''} onChange={v => void savePrefs(props.id, { note: v })} />;
}

export function openNotes(session: Session, entry: Entry, ex: Exercise) {
  const when = session.date === state.today ? 'Just today' : 'Just this workout';
  pushSheet(`Notes · ${ex.name}`, () => (
    <div class="stack">
      <LastingNote id={ex.id} />
      <NoteField label={when} placeholder="e.g. left shoulder tight" value={entry.note ?? ''} onChange={v => {
        if (v) entry.note = v; else delete entry.note;
        void saveSession(session);
      }} />
      <span class="muted tiny">Notes save as you type.</span>
    </div>
  ));
}

export function openExerciseSettings(ex: Exercise) {
  pushSheet(ex.name, () => <ExerciseSettings id={ex.id} />);
}
