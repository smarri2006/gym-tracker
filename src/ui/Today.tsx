import { useRef, useState } from 'preact/hooks';
import type { CardioLog, Entry, Exercise, Session, SetRow } from '../types';
import {
  state, seed, useStore, todaySession, saveSession, completeSession, reopenSession, setOverride,
  saveSettings, saveTemplate, todayDayType, hasLoggedWork
} from '../store';
import { emptySet, lastEntryFor, newEntry, workingSets } from '../logic/sets';
import { setFlags, suggestBump } from '../logic/safety';
import { fmtDate, daysBetween } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { NumField, pushSheet, closeSheet, popSheet, toast, confirmDialog } from './common';
import { startRest } from './timer';
import { openBank, openExerciseDetail, openQuickAdd } from './Bank';

export function TodayView(props: { goSettings: () => void }) {
  const st = useStore();
  const session = todaySession();
  const tpl = st.templates.get(session.dayType);
  const dayName = tpl?.name ?? session.dayType;
  const scheduled = todayDayType() === seed.cycle[st.cycle.index % seed.cycle.length];
  const isRest = session.dayType === 'rest';
  const cycleDay = (st.cycle.index % seed.cycle.length) + 1;

  const save = (s: Session = session) => saveSession(s);

  const backupDue = needsBackupReminder();
  const extrasAvailable = (tpl?.extras ?? []).filter(id => !session.entries.some(e => e.exerciseId === id));

  return (
    <div class="view">
      <header class="today-head">
        <div>
          <div class="muted small">{fmtDate(st.today)} · cycle day {cycleDay}/8{!scheduled && ' · override'}</div>
          <h1>{dayName}</h1>
        </div>
        <button class="chip" onClick={() => openDayPicker()}>Change day</button>
      </header>

      <div class="row gap wrap">
        <label class="chip select-chip">
          <span class="muted">Gym:</span>
          <select value={session.profile} onChange={e => {
            const p = (e.target as HTMLSelectElement).value;
            session.profile = p; void saveSettings({ activeProfile: p }); void save();
          }}>
            {st.settings.gymProfiles.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        {session.completed && <span class="badge ok">Completed ✓</span>}
      </div>

      {backupDue && (
        <div class="banner">
          It has been a while since your last backup.
          <button class="link" onClick={props.goSettings}>Back up now</button>
        </div>
      )}

      {isRest && !session.completed && (
        <div class="card center">
          <p>Rest day. Recover, eat, sleep.</p>
          <button class="btn primary" onClick={() => completeSession(session).then(() => toast('Rest day done. Cycle advanced.'))}>Mark rest day done</button>
        </div>
      )}

      <EntryList session={session} onChange={() => save()} />

      {!isRest && (
        <div class="stack">
          {extrasAvailable.length > 0 && (
            <div>
              <div class="muted small">Suggested extras</div>
              <div class="row gap wrap">
                {extrasAvailable.map(id => {
                  const ex = st.exercises.get(id); if (!ex) return null;
                  return <button key={id} class="chip" onClick={() => addToSession(ex, true)}>+ {ex.name}</button>;
                })}
              </div>
            </div>
          )}
          <div class="row gap">
            <button class="btn grow" onClick={() => openBank({ mode: 'add' })}>+ Add from bank</button>
            <button class="btn grow" onClick={() => openQuickAdd()}>Quick add</button>
          </div>
          <div class="row gap">
            <button class="btn ghost small-btn" onClick={() => saveOrderAsTemplate(session)}>Save order as template</button>
          </div>
          {session.completed
            ? <button class="btn" onClick={() => reopenSession(session)}>Reopen workout</button>
            : <button class="btn primary big" disabled={!hasLoggedWork(session)} onClick={() => finish(session)}>Finish workout</button>}
        </div>
      )}
    </div>
  );
}

function needsBackupReminder(): boolean {
  if (state.lastBackupAt) return daysBetween(state.lastBackupAt.slice(0, 10), state.today) >= 14;
  // Never backed up: remind once app-entered data is about two weeks old (imported history is still in the source file).
  const dates = [
    ...[...state.sessions.values()].filter(s => s.source !== 'import' && hasLoggedWork(s)).map(s => s.date),
    ...state.diet.keys()
  ].sort();
  return dates.length > 0 && daysBetween(dates[0], state.today) >= 14;
}

async function finish(s: Session) {
  const undone = s.entries.reduce((a, e) => a + e.sets.filter(x => !x.done && (x.weight !== null || x.reps !== null)).length, 0);
  if (undone && !confirmDialog(`${undone} filled set(s) are not ticked and will not count. Finish anyway?`)) return;
  await completeSession(s);
  toast('Workout saved. Cycle advanced.');
}

async function saveOrderAsTemplate(s: Session) {
  const t = state.templates.get(s.dayType); if (!t) return;
  const ids = s.entries.filter(e => !state.exercises.get(e.exerciseId)?.oneOff).map(e => e.exerciseId);
  const main = ids.slice(0, 8);
  const extras = [...ids.slice(8), ...t.extras.filter(id => !ids.includes(id))].slice(0, 4);
  await saveTemplate({ ...t, main, extras });
  toast('Template updated.');
}

export function addToSession(ex: Exercise, extra = true) {
  const s = todaySession();
  s.entries.push(newEntry(ex, extra));
  void saveSession(s);
  toast(`Added ${ex.name}`);
}

function openDayPicker() {
  const id = pushSheet('Do this day instead', () => {
    const current = todayDayType();
    const scheduled = seed.cycle[state.cycle.index % seed.cycle.length];
    return (
      <div class="stack">
        {Object.keys(seed.dayTypes).map(dt => (
          <button key={dt} class={`btn ${dt === current ? 'primary' : ''}`} onClick={async () => {
            const s = state.sessions.get(state.today);
            if (s && hasLoggedWork(s) && s.dayType !== dt && !confirmDialog('You already logged sets today. Switch anyway? Logged sets stay in history.')) return;
            if (s && hasLoggedWork(s)) { s.dayType = dt; await saveSession(s); }
            await setOverride(dt === scheduled ? null : dt);
            closeSheet(id);
          }}>
            {state.templates.get(dt)?.name ?? dt}{dt === scheduled ? ' (scheduled)' : ''}
          </button>
        ))}
      </div>
    );
  });
}

// ---------- list with drag-to-reorder ----------
function EntryList(props: { session: Session; onChange: () => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; startY: number; mids: number[]; el: HTMLElement; to: number } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const onDown = (e: PointerEvent, i: number) => {
    const list = listRef.current; if (!list) return;
    const items = [...list.children] as HTMLElement[];
    const mids = items.map(el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
    drag.current = { from: i, startY: e.clientY, mids, el: items[i], to: i };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(i);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dy = e.clientY - d.startY;
    d.el.style.transform = `translateY(${dy}px)`;
    const y = d.mids[d.from] + dy;
    let to = 0; for (let k = 0; k < d.mids.length; k++) if (y > d.mids[k]) to = k;
    if (y < d.mids[0]) to = 0;
    d.to = to;
  };
  const onUp = () => {
    const d = drag.current; if (!d) return;
    d.el.style.transform = '';
    drag.current = null; setDragging(null);
    if (d.to !== d.from) {
      const arr = props.session.entries; const [m] = arr.splice(d.from, 1); arr.splice(d.to, 0, m);
      props.onChange();
    }
  };

  return (
    <div class="entry-list" ref={listRef}>
      {props.session.entries.map((entry, i) => (
        <ExerciseCard
          key={entry.uid} entry={entry} session={props.session} index={i} dragging={dragging === i}
          onChange={props.onChange}
          handle={{ onPointerDown: (e: PointerEvent) => onDown(e, i), onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp }}
        />
      ))}
    </div>
  );
}

// ---------- exercise card ----------
function ExerciseCard(props: {
  entry: Entry; session: Session; index: number; dragging: boolean; onChange: () => void;
  handle: Record<string, (e: PointerEvent) => void>;
}) {
  const st = state;
  const { entry, session } = props;
  const ex = st.exercises.get(entry.exerciseId);
  const cues = st.settings.safetyCues;
  const doneCount = ex ? workingSets(entry, ex).length : 0;
  const allDone = entry.cardio ? entry.cardio.done : entry.sets.length > 0 && entry.sets.every(s => s.done);
  const [open, setOpen] = useState(!allDone && props.index === firstOpenIndex(session));
  if (!ex) return <div class="card">Unknown exercise ({entry.exerciseId})</div>;

  const last = lastEntryFor([...st.sessions.values()], ex.id, session.profile, session.date, entry.variant, st.exercises);
  const highStrain = cues.enabled && ex.strain === 'high';
  const bump = suggestBump(entry.sets, ex, cues);

  return (
    <div class={`card ex-card ${props.dragging ? 'dragging' : ''} ${allDone ? 'is-done' : ''}`}>
      <div class="ex-head">
        <span class="drag-handle" aria-label="Drag to reorder" {...props.handle}>⋮⋮</span>
        <button class="ex-title" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span class="name">{ex.name}</span>
          <span class="muted small">
            {entry.variant && <span class="tag">{entry.variant}</span>}
            {ex.tracking === 'duration_distance'
              ? (entry.cardio?.done ? ' done' : '')
              : ` ${doneCount}/${entry.sets.length} sets`}
            {entry.extra && ' · extra'}
          </span>
        </button>
        {highStrain && <span class="badge warn">High strain</span>}
        <button class="icon-btn" aria-label={`Options for ${ex.name}`} onClick={() => openEntryMenu(session, entry, ex)}>⋯</button>
      </div>

      {open && (
        <div class="ex-body">
          {cues.enabled && cues.breathingReminder && ex.tracking !== 'duration_distance' && (
            <div class="cue">Breathe out through the effort; don't hold your breath.</div>
          )}
          {ex.tracking === 'duration_distance'
            ? <CardioForm entry={entry} last={last} onChange={props.onChange} />
            : <SetsForm entry={entry} ex={ex} last={last} onChange={props.onChange} />}
          {bump && <div class="cue good">All sets hit {cues.repCap} reps. Try a small weight bump next time.</div>}
          {last && <div class="muted small">Last ({fmtDate(sessionDateOf(last))}): {summarize(last, ex)}</div>}
        </div>
      )}
    </div>
  );
}

function firstOpenIndex(s: Session): number {
  return s.entries.findIndex(e => (e.cardio ? !e.cardio.done : !e.sets.every(x => x.done)));
}

function sessionDateOf(entry: Entry): string {
  for (const s of state.sessions.values()) if (s.entries.includes(entry)) return s.date;
  return state.today;
}

export function summarize(e: Entry, ex: Exercise | undefined): string {
  if (e.cardio) {
    const c = e.cardio;
    return [c.minutes != null && `${fmtNum(c.minutes)} min`, c.distance != null && `${fmtNum(c.distance, 2)} ${state.settings.distanceUnit}`, c.avgHr != null && `${c.avgHr} bpm`].filter(Boolean).join(', ');
  }
  return workingSets(e, ex).map(s => (s.weight != null ? `${fmtNum(s.weight)}×${s.reps}` : `${s.reps} reps`)).join(', ');
}

function SetsForm(props: { entry: Entry; ex: Exercise; last: Entry | null; onChange: () => void }) {
  const { entry, ex, last } = props;
  const cues = state.settings.safetyCues;
  const unit = state.settings.weightUnit;
  const weightLabel = ex.tracking === 'assisted_reps' ? `Assist ${unit}` : ex.tracking === 'bodyweight_reps' ? `+${unit}` : unit;
  const lastSets = last ? workingSets(last, ex) : [];

  const tick = (i: number) => {
    const s = entry.sets[i];
    if (s.done) { s.done = false; props.onChange(); return; }
    const ref = lastSets[i] ?? lastSets[lastSets.length - 1];
    if (s.weight === null && ref?.weight != null && ex.tracking !== 'bodyweight_reps') s.weight = ref.weight;
    if (s.reps === null && ref?.reps != null) s.reps = ref.reps;
    const candidate: SetRow = { ...s, done: true };
    if (!workingSets({ ...entry, sets: [candidate] }, ex).length) {
      toast(ex.tracking === 'weight_reps' ? 'Enter weight and reps first.' : 'Enter reps first.');
      props.onChange();
      return;
    }
    s.done = true;
    props.onChange();
    startRest(state.settings.restSeconds);
  };

  return (
    <div class="sets">
      <div class="set-row head">
        <span>Set</span><span>{weightLabel}</span><span>Reps</span><span>RIR</span><span />
      </div>
      {entry.warmup && ex.tracking !== 'bodyweight_reps' && (
        <div class="set-row warm">
          <span class="muted">W</span>
          <NumField kind="weight" value={entry.warmup.weight} ariaLabel="Warmup weight" placeholder={fmtNum(last?.warmup?.weight) || '—'}
            onChange={n => { entry.warmup!.weight = n; props.onChange(); }} />
          <NumField kind="reps" value={entry.warmup.reps} ariaLabel="Warmup reps" placeholder="—"
            onChange={n => { entry.warmup!.reps = n; props.onChange(); }} />
          <span class="muted small">warmup</span><span />
        </div>
      )}
      {entry.sets.map((s, i) => {
        const f = setFlags(s, cues);
        const ref = lastSets[i] ?? lastSets[lastSets.length - 1];
        return (
          <div class={`set-row ${s.done ? 'done' : ''}`} key={i}>
            <span>{i + 1}</span>
            <NumField kind="weight" value={s.weight} ariaLabel={`Set ${i + 1} weight`} placeholder={fmtNum(ref?.weight) || (ex.tracking === 'bodyweight_reps' ? '0' : '')}
              onChange={n => { s.weight = n; props.onChange(); }} />
            <NumField kind="reps" value={s.reps} ariaLabel={`Set ${i + 1} reps`} placeholder={ref?.reps != null ? String(ref.reps) : ''} flag={f.overCap}
              onChange={n => { s.reps = n; props.onChange(); }} />
            <NumField kind="rir" value={s.rir} ariaLabel={`Set ${i + 1} reps in reserve`} placeholder="0-3" flag={f.rirZero}
              onChange={n => { s.rir = n; props.onChange(); }} />
            <button class={`tick ${s.done ? 'on' : ''}`} aria-label={s.done ? `Untick set ${i + 1}` : `Tick set ${i + 1}`} aria-pressed={s.done} onClick={() => tick(i)}>✓</button>
            {(f.overCap || f.rirZero) && (
              <div class="flag-note">
                {f.overCap && `Above ${cues.repCap}-rep cap. `}{f.rirZero && 'RIR 0: leave a rep in the tank.'}
              </div>
            )}
          </div>
        );
      })}
      <div class="row gap">
        <button class="btn ghost small-btn" onClick={() => { entry.sets.push(emptySet()); props.onChange(); }}>+ Set</button>
        {entry.sets.length > 1 && !entry.sets[entry.sets.length - 1].done && (
          <button class="btn ghost small-btn" onClick={() => { entry.sets.pop(); props.onChange(); }}>− Set</button>
        )}
      </div>
    </div>
  );
}

function CardioForm(props: { entry: Entry; last: Entry | null; onChange: () => void }) {
  const c = props.entry.cardio as CardioLog;
  const lc = props.last?.cardio;
  const set = (patch: Partial<CardioLog>) => { Object.assign(c, patch); props.onChange(); };
  return (
    <div class="stack">
      <div class="grid2">
        <label>Minutes<NumField kind="minutes" value={c.minutes} placeholder={fmtNum(lc?.minutes)} onChange={n => set({ minutes: n })} /></label>
        <label>Distance ({state.settings.distanceUnit})<NumField kind="distance" value={c.distance} placeholder={fmtNum(lc?.distance, 2)} onChange={n => set({ distance: n })} /></label>
        <label>Avg HR (optional)<NumField kind="hr" value={c.avgHr} placeholder="bpm" onChange={n => set({ avgHr: n })} /></label>
        <div>
          <div class="small">Could talk in full sentences?</div>
          <div class="seg">
            <button class={c.talk === true ? 'on' : ''} onClick={() => set({ talk: c.talk === true ? null : true })}>Yes</button>
            <button class={c.talk === false ? 'on' : ''} onClick={() => set({ talk: c.talk === false ? null : false })}>No</button>
          </div>
        </div>
      </div>
      <button class={`btn ${c.done ? '' : 'primary'}`} onClick={() => {
        if (!c.done && c.minutes === null) { toast('Enter minutes first.'); return; }
        set({ done: !c.done });
      }}>{c.done ? 'Undo done' : 'Mark done'}</button>
    </div>
  );
}

// ---------- per-entry menu ----------
function openEntryMenu(session: Session, entry: Entry, ex: Exercise) {
  const id = pushSheet(ex.name, () => (
    <div class="stack">
      <button class="btn" onClick={() => { closeSheet(id); openSwap(session, entry, ex); }}>Swap…</button>
      <button class="btn" onClick={() => { closeSheet(id); openExerciseDetail(ex.id); }}>Form tip & muscles</button>
      <button class="btn" onClick={() => { closeSheet(id); openVariant(session, entry); }}>Variant tag{entry.variant ? `: ${entry.variant}` : ''}</button>
      <button class="btn danger" onClick={() => {
        if (entry.sets.some(s => s.done) && !confirmDialog('This removes the logged sets for this exercise today. Continue?')) return;
        session.entries = session.entries.filter(e => e !== entry);
        void saveSession(session); closeSheet(id);
      }}>Remove from today</button>
    </div>
  ));
}

function openVariant(session: Session, entry: Entry) {
  const known = new Set<string>(['dumbbell', 'machine', 'cable', 'barbell', 'smith']);
  for (const s of state.sessions.values()) for (const e of s.entries) if (e.exerciseId === entry.exerciseId && e.variant) known.add(e.variant);
  let text = entry.variant ?? '';
  const id = pushSheet('Variant tag', () => (
    <div class="stack">
      <p class="muted small">History and prefills only compare sessions with the same tag.</p>
      <input class="text" value={text} placeholder="e.g. dumbbell" onInput={e => { text = (e.target as HTMLInputElement).value; }} />
      <div class="row gap wrap">
        {[...known].map(k => <button key={k} class="chip" onClick={() => { entry.variant = k; void saveSession(session); closeSheet(id); }}>{k}</button>)}
      </div>
      <div class="row gap">
        <button class="btn primary grow" onClick={() => { entry.variant = text.trim() || undefined; void saveSession(session); closeSheet(id); }}>Save</button>
        <button class="btn grow" onClick={() => { entry.variant = undefined; void saveSession(session); closeSheet(id); }}>Clear</button>
      </div>
    </div>
  ));
}

function openSwap(session: Session, entry: Entry, ex: Exercise) {
  const primary = Object.entries(ex.muscles).filter(([, w]) => w >= 1).map(([r]) => r)[0];
  openBank({
    mode: 'swap', region: primary ?? null, excludeId: ex.id,
    onPick: picked => {
      const id = pushSheet(`Swap to ${picked.name}`, () => (
        <div class="stack">
          <p class="muted small">Past history stays with {ex.name}; new sets log under {picked.name}.</p>
          <button class="btn primary" onClick={() => { doSwap(session, entry, picked, false); closeSheet(id); popSheet(); }}>Just today</button>
          <button class="btn" onClick={() => { doSwap(session, entry, picked, true); closeSheet(id); popSheet(); }}>Make permanent</button>
        </div>
      ));
    }
  });
}

function doSwap(session: Session, entry: Entry, picked: Exercise, permanent: boolean) {
  const idx = session.entries.indexOf(entry);
  const fresh = newEntry(picked, entry.extra);
  if (entry.sets.some(s => s.done) || entry.cardio?.done) session.entries.splice(idx + 1, 0, fresh); // keep logged work
  else session.entries.splice(idx, 1, fresh);
  void saveSession(session);
  if (permanent) {
    const t = state.templates.get(session.dayType);
    if (t) {
      const swapIn = (arr: string[]) => arr.map(id => (id === entry.exerciseId ? picked.id : id));
      const inTpl = t.main.includes(entry.exerciseId) || t.extras.includes(entry.exerciseId);
      void saveTemplate({ ...t, main: inTpl ? swapIn(t.main) : [...t.main, picked.id], extras: swapIn(t.extras).filter(id => id !== picked.id || !t.main.includes(picked.id)) });
    }
  }
  toast(permanent ? `Swapped in ${picked.name} (template updated)` : `Swapped in ${picked.name} for today`);
}
