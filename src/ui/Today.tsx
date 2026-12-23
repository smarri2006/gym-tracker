import { useRef, useState } from 'preact/hooks';
import type { CardioLog, Entry, Exercise, FaultReason, Session, SetRow } from '../types';
import {
  state, useStore, dayChoices, todaySession, saveSession, completeSession, reopenSession, setOverride, skipToday, takeDayOff,
  saveSettings, saveTemplate, todayDayType, hasLoggedWork, makeEntry, prefsFor, sameSideAs, sidesFor
} from '../store';
import { FAULT_LABELS, cleanSets, emptySet, isFaultReason, lastEntryFor, workingSets } from '../logic/sets';
import { entryRecords, priorSets, type SetRecord } from '../logic/records';
import { fmtReps, isSplit, setSplitReps, sideGroup, splitDiffers, splitEntry, unsplitEntry } from '../logic/sides';
import { setFlags, suggestBump } from '../logic/safety';
import { fmtDate, daysBetween, parseISODate } from '../logic/dates';
import { skipDay } from '../logic/cycle';
import { fmtNum } from '../logic/validate';
import { shortLabel } from '../logic/splits';
import { RestGraphic } from './FormAnimation';
import { NumField, pushSheet, closeSheet, popSheet, toast, confirmDialog } from './common';
import { startRest } from './timer';
import { openBank, openExerciseDetail, openQuickAdd } from './Bank';
import { fmtRest, openExerciseSettings, openNotes, restFor } from './ExercisePrefs';
import { Icon, Ring, type IconName } from './icons';


export function TodayView(props: { goSettings: () => void }) {
  const st = useStore();
  const session = todaySession();
  const tpl = st.templates.get(session.dayType);
  const dayName = tpl?.name ?? session.dayType;
  const rotation = st.split.days;
  const n = rotation.length;
  const idx = ((st.cycle.index % n) + n) % n;
  const overridden = todayDayType() !== rotation[idx];
  const isRest = session.dayType === 'rest';

  const save = (s: Session = session) => saveSession(s);
  const backupDue = needsBackupReminder();
  const extrasAvailable = (tpl?.extras ?? []).filter(id => !session.entries.some(e => e.exerciseId === id));
  const totalSets = session.entries.reduce((a, e) => a + (e.cardio ? 1 : e.sets.length), 0);
  const doneSets = session.entries.reduce((a, e) => a + (e.cardio ? (e.cardio.done ? 1 : 0) : workingSets(e, st.exercises.get(e.exerciseId)).length), 0);
  const longDate = parseISODate(st.today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div class="view">
      <header class="page-head">
        <div class="grow">
          <div class="over">{longDate}</div>
          <h1>{dayName}</h1>
        </div>
        <button class="icon-btn filled" aria-label="Do a different day" onClick={openDayPicker}><Icon name="swap" size={20} /></button>
      </header>

      <div class="stack tight">
        <button class="cycle-strip link-reset" onClick={openDayPicker} aria-label="Cycle position, tap to change day" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
          {rotation.map((d, i) => (
            <span key={i} class={`cs ${i === idx ? 'now' : i < idx ? 'past' : ''}`}>
              <span class="bar" />{d === 'rest' ? 'Rest' : shortLabel(st.templates.get(d)?.name ?? d)}
            </span>
          ))}
        </button>
        <div class="row between">
          <span class="over small">Day {idx + 1} of {n}{overridden ? ' · doing a different day' : ''}</span>
          {!isRest && <label class="pill">
            <span class="muted">Gym</span>
            <select value={session.profile} aria-label="Gym profile" onChange={e => {
              const p = (e.target as HTMLSelectElement).value;
              session.profile = p; void saveSettings({ activeProfile: p }); void save();
            }}>
              {[...new Set([...st.settings.gymProfiles, session.profile])].map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <Icon name="chevronDown" size={14} class="muted" />
          </label>}
        </div>
      </div>

      {!st.settings.configImported && (
        <div class="setup-card">
          <div class="over" style={{ color: 'var(--accent-hi)' }}>Getting started</div>
          <h3>Make it yours</h3>
          <div class="dim small">Answer a few questions in any AI chat to set up your gyms, units and, if you want, diet targets. Not sure of a number? It suggests one. It all stays on this phone.</div>
          <button class="btn primary sm" style={{ alignSelf: 'flex-start' }} onClick={props.goSettings}>Set up</button>
        </div>
      )}

      {backupDue && (
        <button class="notice warn link-reset" onClick={props.goSettings}>
          <Icon name="download" class="icon" />
          <span class="grow">It's been a while since your last backup. Tap to export.</span>
          <Icon name="chevronRight" size={18} class="chev" />
        </button>
      )}

      {session.completed && !isRest && (
        <div class="done-card">
          <Icon name="check" size={26} class="icon" stroke={2.2} />
          <div class="grow">
            <div class="serif" style={{ fontSize: '1.15rem' }}>Workout complete</div>
            <div class="muted small">{doneSets} sets logged. Cycle moved on.</div>
          </div>
          <button class="btn sm" onClick={() => reopenSession(session)}>Reopen</button>
        </div>
      )}

      {isRest && <RestGraphic />}
      {isRest && !session.completed && <button class="btn danger solid block" onClick={skipRest}>Skip rest day</button>}

      {!isRest && (
        <section class="section">
          <div class="row between">
            <span class="label">{session.entries.length} exercises</span>
            <span class="tiny muted num">{doneSets} / {totalSets} sets</span>
          </div>
          <EntryList session={session} onChange={() => save()} />
        </section>
      )}

      {!isRest && (
        <div class="stack">
          {extrasAvailable.length > 0 && (
            <div class="stack tight">
              <span class="label">Suggested extras</span>
              <div class="chips">
                {extrasAvailable.map(id => {
                  const ex = st.exercises.get(id); if (!ex) return null;
                  return <button key={id} class="pill" onClick={() => addToSession(ex, true)}><Icon name="plus" size={15} class="accent" />{ex.name}</button>;
                })}
              </div>
            </div>
          )}
          <div class="row gap">
            <button class="btn outline grow" onClick={() => openBank({ mode: 'add' })}><Icon name="search" size={18} />Exercise bank</button>
            <button class="btn outline grow" onClick={() => openQuickAdd()}><Icon name="plus" size={18} />New exercise</button>
          </div>
          {!session.completed && (
            <button class="btn primary big block" disabled={!hasLoggedWork(session)} onClick={() => finish(session)}>Finish workout</button>
          )}
          {!session.completed && !hasLoggedWork(session) && (
            <button class="btn danger solid block" onClick={() => openSkip(dayName)}>Skip {dayName}</button>
          )}
          <button class="btn ghost sm" style={{ alignSelf: 'center' }} onClick={() => saveOrderAsTemplate(session)}>Save this order as the {dayName} template</button>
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

/** What today's day turns into when it is skipped. */
function nextUp(): string {
  const next = state.split.days[skipDay(state.split.days, state.cycle, state.today).index];
  return next === 'rest' ? 'Rest' : state.templates.get(next)?.name ?? next;
}

/** Skip today's workout, before any set is logged: do the next day now, or take today off. The cycle moves on either way. */
function openSkip(dayName: string) {
  const next = nextUp();
  const id = pushSheet(`Skip ${dayName}`, () => {
    const pick = async (go: () => Promise<void>, done: string) => { closeSheet(id); await go(); window.scrollTo(0, 0); toast(done); };
    return (
      <div class="list">
        <button class="item" onClick={() => pick(skipToday, `Skipped ${dayName}`)}>
          <span class="item-main">
            <span class="item-title">{next === 'Rest' ? 'Rest today' : `Do ${next} today`}</span>
            <span class="muted small">{next === 'Rest' ? 'Use the rest day in your cycle now. The workout after it is up tomorrow.' : 'Move on to the next day in your cycle now.'}</span>
          </span>
          <Icon name="chevronRight" size={18} class="chev" />
        </button>
        <button class="item" onClick={() => pick(takeDayOff, `Day off. Tomorrow: ${next}`)}>
          <span class="item-main">
            <span class="item-title">Take today off</span>
            <span class="muted small">The cycle still moves on. Tomorrow: {next}.</span>
          </span>
          <Icon name="chevronRight" size={18} class="chev" />
        </button>
      </div>
    );
  });
}

async function skipRest() {
  const next = nextUp();
  if (!confirmDialog(`Skip this rest day? Today moves on to ${next === 'Rest' ? 'the next rest day' : next}.`)) return;
  await skipToday();
  window.scrollTo(0, 0);
  toast('Skipped rest day');
}

async function finish(s: Session) {
  const undone = s.entries.reduce((a, e) => a + e.sets.filter(x => !x.done && (x.weight !== null || x.reps !== null)).length, 0);
  if (undone && !confirmDialog(`${undone} filled set(s) are not ticked and will not count. Finish anyway?`)) return;
  await completeSession(s);
  toast('Workout saved');
}

async function saveOrderAsTemplate(s: Session) {
  const t = state.templates.get(s.dayType); if (!t) return;
  const ids = s.entries.filter(e => !state.exercises.get(e.exerciseId)?.oneOff).map(e => e.exerciseId);
  const main = ids.slice(0, 8);
  const extras = [...ids.slice(8), ...t.extras.filter(id => !ids.includes(id))].slice(0, 4);
  await saveTemplate({ ...t, main, extras });
  toast('Template updated');
}

/** Adds to today's workout, or to the past workout on `date`. */
export function addToSession(ex: Exercise, extra = true, date = state.today) {
  const s = date === state.today ? todaySession() : state.sessions.get(date);
  if (!s) return;
  s.entries.push(makeEntry(ex, extra));
  void saveSession(s);
  toast(`Added ${ex.name}`);
}

function openDayPicker() {
  const id = pushSheet('Choose a day', () => {
    const current = todayDayType();
    const scheduled = state.split.days[state.cycle.index % state.split.days.length];
    return (
      <div class="list">
        {dayChoices().map(dt => {
          const t = state.templates.get(dt);
          return (
            <button key={dt} class="item" onClick={async () => {
              const s = state.sessions.get(state.today);
              if (s && hasLoggedWork(s) && s.dayType !== dt && !confirmDialog('You already logged sets today. Switch anyway? Logged sets stay in history.')) return;
              if (s && hasLoggedWork(s)) { s.dayType = dt; await saveSession(s); }
              await setOverride(dt === scheduled ? null : dt);
              closeSheet(id);
            }}>
              <span class="item-main">
                <span class="over small">{dt === scheduled ? 'Scheduled today' : `${t?.main.length ?? 0} exercises`}</span>
                <span class="item-title" style={dt === current ? { color: 'var(--accent)' } : undefined}>{t?.name ?? dt}</span>
              </span>
              {dt === current && <Icon name="check" class="accent" />}
            </button>
          );
        })}
      </div>
    );
  });
}

// ---------- list with drag-to-reorder ----------
export function EntryList(props: { session: Session; onChange: () => void }) {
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
    <div ref={listRef}>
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
  const isCardio = ex?.tracking === 'duration_distance';
  const doneCount = ex ? (isCardio ? (entry.cardio?.done ? 1 : 0) : workingSets(entry, ex).length) : 0;
  const total = isCardio ? 1 : entry.sets.length;
  const allDone = total > 0 && doneCount >= total;
  const [open, setOpen] = useState(!allDone && props.index === firstOpenIndex(session));
  if (!ex) return <div class="ex"><div class="ex-head muted">Unknown exercise ({entry.exerciseId})</div></div>;

  const sessions = [...st.sessions.values()];
  const sameSide = sameSideAs(entry);
  const last = lastEntryFor(sessions, ex.id, session.profile, session.date, entry.variant, st.exercises, sameSide);
  const records = doneCount && !isCardio ? entryRecords(entry, ex, priorSets(sessions, entry, session, ex, sameSide)) : [];
  const mode = sidesFor(ex.id);
  const oneSide = sideGroup(entry, mode) === 'single';
  const note = prefsFor(ex.id).note;
  const highStrain = cues.enabled && ex.strain === 'high';
  const bump = suggestBump(entry.sets, ex, cues);
  const meta = [`${props.index + 1}`, oneSide && mode !== 'single' ? 'one side' : null, entry.variant, entry.extra ? 'extra' : null].filter(Boolean).join(' · ');

  return (
    <div class={`ex ${open ? 'open' : ''} ${props.dragging ? 'dragging' : ''} ${allDone ? 'done' : ''}`}>
      <div class="ex-head">
        <span class="drag-handle" aria-label="Drag to reorder" {...props.handle}><Icon name="grip" size={18} /></span>
        <button class="ex-title" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span class="over small">{meta}{highStrain && <span class="badge accent" style={{ marginLeft: '8px', fontStyle: 'normal' }}>High strain</span>}{records.some(Boolean) && <span class="badge accent" style={{ marginLeft: '8px', fontStyle: 'normal' }}>Record</span>}</span>
          <span class="item-title">{ex.name}</span>
          {!open && last && !allDone && <span class="last-line">Last: <b>{summarize(last, ex)}</b></span>}
        </button>
        <button class="link-reset" onClick={() => setOpen(!open)} aria-label={`${doneCount} of ${total} done`}>
          {allDone
            ? <span class="tick on" style={{ width: '34px', height: '34px' }}><Icon name="check" size={18} stroke={2.4} /></span>
            : <Ring value={total ? doneCount / total : 0} size={34}>
                <text x="17" y="21" text-anchor="middle" font-size="11" fill="var(--text-2)" font-family="var(--sans)" font-weight="600">{doneCount}/{total}</text>
              </Ring>}
        </button>
        <button class="icon-btn" aria-label={`Options for ${ex.name}`} onClick={() => openEntryMenu(session, entry, ex)}><Icon name="dots" /></button>
      </div>

      {open && (
        <div class="ex-body">
          {(note || entry.note) && (
            <button class="cue link-reset" onClick={() => openNotes(session, entry, ex)} aria-label={`Edit notes for ${ex.name}`}>
              <Icon name="file" size={18} class="icon" />
              <span class="stack" style={{ gap: '4px' }}>
                {note && <span class="note-text">{note}</span>}
                {entry.note && <span class="note-text"><span class="muted">{session.date === st.today ? 'Today: ' : 'That day: '}</span>{entry.note}</span>}
              </span>
            </button>
          )}
          {!isCardio && (mode === 'either' || (mode === 'both' && oneSide)) && <SideSwitch entry={entry} onChange={props.onChange} />}
          {cues.enabled && cues.breathingReminder && !isCardio && (
            <div class="cue"><Icon name="wind" size={18} class="icon" />Breathe out through the effort; don't hold your breath.</div>
          )}
          {isCardio
            ? <CardioForm entry={entry} last={last} onChange={props.onChange} />
            : <SetsForm entry={entry} ex={ex} last={last} records={records} oneSide={oneSide} rest={session.date === st.today} onChange={props.onChange} />}
          {bump && <div class="cue good"><Icon name="arrowUp" size={18} class="icon" />Every set hit {cues.repCap} reps. Try a small weight bump next time.</div>}
          {last
            ? <span class="last-line">Last time · {fmtDate(sessionDateOf(last))}: <b>{summarize(last, ex)}</b></span>
            : <span class="last-line">First time at {session.profile}{!isCardio && mode === 'either' && oneSide ? ', one side' : ''}</span>}
          <div class="row between">
            <button class="link small" onClick={() => openNotes(session, entry, ex)}>{note || entry.note ? 'Edit notes' : 'Add note'}</button>
            {!isCardio && <button class="link small" onClick={() => openExerciseSettings(ex)}>Rest {fmtRest(restFor(ex.id))}</button>}
            <button class="link small" onClick={() => openExerciseDetail(ex.id, session.date)}>Form tip</button>
          </div>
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
    return [c.minutes != null && `${fmtNum(c.minutes)} min`, c.distance != null && `${fmtNum(c.distance, 2)} ${state.settings.distanceUnit}`, c.avgHr != null && `${c.avgHr} bpm`].filter(Boolean).join(' · ');
  }
  return workingSets(e, ex)
    .map(s => (s.weight != null ? `${fmtNum(s.weight)}×${fmtReps(s)}` : `${fmtReps(s)} reps`) + (s.fault ? ' (faulty)' : ''))
    .join('  ');
}

function SideSwitch(props: { entry: Entry; onChange: () => void }) {
  const { entry } = props;
  const pick = (side: 'both' | 'single') => {
    if (side === 'both') {
      if (splitDiffers(entry) && !confirmDialog('Left and right reps differ. Switching to both sides keeps only the lower number. Continue?')) return;
      unsplitEntry(entry);
    }
    entry.side = side;
    props.onChange();
  };
  return (
    <div class="seg" role="group" aria-label="Sides">
      <button class={entry.side === 'both' ? 'on' : ''} aria-pressed={entry.side === 'both'} onClick={() => pick('both')}>Both sides</button>
      <button class={entry.side === 'single' ? 'on' : ''} aria-pressed={entry.side === 'single'} onClick={() => pick('single')}>One side</button>
    </div>
  );
}

function recordText(r: SetRecord, s: SetRow, ex: Exercise): string {
  const unit = state.settings.weightUnit;
  if (r.kind === 'reps') return `Record: most reps${s.weight ? ` at ${fmtNum(s.weight)} ${unit}` : ''}, up from ${r.previous}`;
  return ex.tracking === 'assisted_reps'
    ? `Record: least assist, down from ${fmtNum(r.previous)} ${unit}`
    : `Record: best weight, up from ${fmtNum(r.previous)} ${unit}`;
}

function SetsForm(props: {
  entry: Entry; ex: Exercise; last: Entry | null; records: (SetRecord | null)[]; oneSide: boolean; rest: boolean; onChange: () => void;
}) {
  const { entry, ex, last, oneSide } = props;
  const split = oneSide && isSplit(entry);
  const cues = state.settings.safetyCues;
  const unit = state.settings.weightUnit;
  const weightLabel = ex.tracking === 'assisted_reps' ? `Assist` : ex.tracking === 'bodyweight_reps' ? `+${unit}` : unit;
  // Prefill from last time's good sets; fall back to all of them if every set was faulty.
  const lastSets = last ? (cleanSets(last, ex).length ? cleanSets(last, ex) : workingSets(last, ex)) : [];

  const tick = (i: number) => {
    const s = entry.sets[i];
    if (s.done) { s.done = false; props.onChange(); return; }
    const ref = lastSets[i] ?? lastSets[lastSets.length - 1];
    if (s.weight === null && ref?.weight != null && ex.tracking !== 'bodyweight_reps') s.weight = ref.weight;
    if (s.reps === null && ref?.reps != null) {
      if (split) { setSplitReps(s, 'l', ref.split ? ref.split.l : ref.reps); setSplitReps(s, 'r', ref.split ? ref.split.r : ref.reps); }
      else s.reps = ref.reps;
    }
    const candidate: SetRow = { ...s, done: true };
    if (!workingSets({ ...entry, sets: [candidate] }, ex).length) {
      toast(ex.tracking === 'weight_reps' ? 'Enter weight and reps first' : 'Enter reps first');
      props.onChange();
      return;
    }
    s.done = true;
    props.onChange();
    if (props.rest) startRest(restFor(ex.id));
  };

  return (
    <div class="sets">
      <div class="set-row head">
        <span /><span>{weightLabel}</span><span>{split ? 'L / R' : oneSide ? 'Reps/side' : 'Reps'}</span><span>RIR</span><span />
      </div>
      {entry.warmup && ex.tracking !== 'bodyweight_reps' && (
        <div class="set-row warm">
          <span class="idx">w</span>
          <NumField kind="weight" value={entry.warmup.weight} ariaLabel="Warmup weight" placeholder={fmtNum(last?.warmup?.weight) || 'warmup'}
            onChange={n => { entry.warmup!.weight = n; props.onChange(); }} />
          <NumField kind="reps" value={entry.warmup.reps} ariaLabel="Warmup reps" placeholder="—"
            onChange={n => { entry.warmup!.reps = n; props.onChange(); }} />
          <span /><span />
        </div>
      )}
      {entry.sets.map((s, i) => {
        const f = setFlags(s, cues);
        const ref = lastSets[i] ?? lastSets[lastSets.length - 1];
        return (
          <div class={`set-row ${s.done ? 'done' : ''} ${s.fault ? 'faulty' : ''}`} key={i}>
            <button class="idx link-reset" aria-label={`Set ${i + 1} options${s.fault ? ', marked faulty' : ''}`} onClick={() => openSetMenu(entry, i, props.onChange)}>
              {s.fault ? '!' : i + 1}
            </button>
            <NumField kind="weight" value={s.weight} ariaLabel={`Set ${i + 1} weight`} placeholder={fmtNum(ref?.weight) || (ex.tracking === 'bodyweight_reps' ? '0' : '')}
              onChange={n => { s.weight = n; props.onChange(); }} />
            {split
              ? <span class="split">
                  {(['l', 'r'] as const).map(side => (
                    <NumField key={side} kind="reps" value={s.split?.[side] ?? null} ariaLabel={`Set ${i + 1} ${side === 'l' ? 'left' : 'right'} reps`}
                      placeholder={String((ref?.split ? ref.split[side] : ref?.reps) ?? side.toUpperCase())} flag={f.overCap}
                      onChange={n => { setSplitReps(s, side, n); props.onChange(); }} />
                  ))}
                </span>
              : <NumField kind="reps" value={s.reps} ariaLabel={`Set ${i + 1} reps${oneSide ? ' per side' : ''}`} placeholder={ref?.reps != null ? String(ref.reps) : ''} flag={f.overCap}
              onChange={n => { s.reps = n; props.onChange(); }} />}
            <NumField kind="rir" value={s.rir} ariaLabel={`Set ${i + 1} reps in reserve`} placeholder="–" flag={f.rirZero}
              onChange={n => { s.rir = n; props.onChange(); }} />
            <button class={`tick ${s.done ? 'on' : ''}`} aria-label={s.done ? `Untick set ${i + 1}` : `Tick set ${i + 1}`} aria-pressed={s.done} onClick={() => tick(i)}>
              <Icon name="check" size={20} stroke={2.4} />
            </button>
            {s.fault && (
              <button class="fault-note link-reset" onClick={() => openSetMenu(entry, i, props.onChange)}>
                Faulty · {isFaultReason(s.fault) ? FAULT_LABELS[s.fault].toLowerCase() : 'not clean'}. Not used for records or next time's prefill.
              </button>
            )}
            {props.records[i] && <div class="pr-note"><Icon name="trophy" size={16} />{recordText(props.records[i]!, s, ex)}</div>}
            {(f.overCap || f.rirZero) && (
              <div class="flag-note">
                {f.overCap && `Above your ${cues.repCap}-rep cap. `}{f.rirZero && 'RIR 0: leave a rep in the tank.'}
              </div>
            )}
          </div>
        );
      })}
      <div class="set-actions">
        <button class="btn ghost sm" onClick={() => { entry.sets.push(split ? { ...emptySet(), split: { l: null, r: null } } : emptySet()); props.onChange(); }}><Icon name="plus" size={16} />Add set</button>
        {entry.sets.length > 1 && !entry.sets[entry.sets.length - 1].done && (
          <button class="btn ghost sm" style={{ color: 'var(--muted)' }} onClick={() => { entry.sets.pop(); props.onChange(); }}>Remove last</button>
        )}
        {oneSide && (
          <button class="btn ghost sm" aria-pressed={split} onClick={() => {
            if (!split) splitEntry(entry);
            else if (!splitDiffers(entry) || confirmDialog('Left and right reps differ. Merging keeps only the lower number. Continue?')) unsplitEntry(entry);
            props.onChange();
          }}>{split ? 'Same reps' : 'Split L/R'}</button>
        )}
      </div>
    </div>
  );
}

/** Mark a set as faulty (reps happened, but were not good reps) or clear the mark. */
function openSetMenu(entry: Entry, i: number, onChange: () => void) {
  const s = entry.sets[i];
  const pick = (reason: FaultReason | undefined) => {
    if (reason) s.fault = reason; else delete s.fault;
    onChange(); closeSheet(id);
  };
  const id = pushSheet(`Set ${i + 1}`, () => (
    <div class="stack">
      <p class="dim small" style={{ margin: 0 }}>
        Mark it faulty if the reps weren't good. It still counts as a set, but it won't count toward records and won't be used to prefill next time.
      </p>
      <div class="list">
        {(Object.keys(FAULT_LABELS) as FaultReason[]).map(r => (
          <button key={r} class="item" aria-pressed={s.fault === r} onClick={() => pick(r)}>
            <span class={`tick ${s.fault === r ? 'on' : ''}`} style={{ width: '24px', height: '24px' }}>{s.fault === r && <Icon name="check" size={14} stroke={2.6} />}</span>
            <span class="item-main"><span class="item-title" style={{ fontSize: '1.05rem' }}>{FAULT_LABELS[r]}</span></span>
          </button>
        ))}
      </div>
      {s.fault && <button class="btn outline block" onClick={() => pick(undefined)}>Not faulty</button>}
      {!s.done && <span class="muted small">Tick the set as well so it counts.</span>}
    </div>
  ));
}

function CardioForm(props: { entry: Entry; last: Entry | null; onChange: () => void }) {
  const c = props.entry.cardio as CardioLog;
  const lc = props.last?.cardio;
  const set = (patch: Partial<CardioLog>) => { Object.assign(c, patch); props.onChange(); };
  return (
    <div class="stack">
      <div class="grid2">
        <label class="field">Minutes<NumField kind="minutes" value={c.minutes} placeholder={fmtNum(lc?.minutes)} onChange={n => set({ minutes: n })} /></label>
        <label class="field">Distance ({state.settings.distanceUnit})<NumField kind="distance" value={c.distance} placeholder={fmtNum(lc?.distance, 2)} onChange={n => set({ distance: n })} /></label>
        <label class="field">Avg heart rate<NumField kind="hr" value={c.avgHr} placeholder="optional" onChange={n => set({ avgHr: n })} /></label>
        <div class="field">Could talk in full sentences?
          <div class="seg">
            <button class={c.talk === true ? 'on' : ''} onClick={() => set({ talk: c.talk === true ? null : true })}>Yes</button>
            <button class={c.talk === false ? 'on' : ''} onClick={() => set({ talk: c.talk === false ? null : false })}>No</button>
          </div>
        </div>
      </div>
      <button class={`btn block ${c.done ? 'outline' : 'primary'}`} onClick={() => {
        if (!c.done && c.minutes === null) { toast('Enter minutes first'); return; }
        set({ done: !c.done });
        if (!c.done) return;
      }}>{c.done ? 'Undo' : 'Mark done'}</button>
    </div>
  );
}

// ---------- per-entry menu ----------
function MenuRow(props: { icon: IconName; label: string; sub?: string; danger?: boolean; onClick: () => void }) {
  return (
    <button class="item" onClick={props.onClick} style={props.danger ? { color: 'var(--danger)' } : undefined}>
      <Icon name={props.icon} class={props.danger ? '' : 'accent'} />
      <span class="item-main"><span class="item-title" style={{ fontSize: '1.05rem' }}>{props.label}</span>{props.sub && <span class="muted small">{props.sub}</span>}</span>
      {!props.danger && <Icon name="chevronRight" size={18} class="chev" />}
    </button>
  );
}

function openEntryMenu(session: Session, entry: Entry, ex: Exercise) {
  const past = session.date !== state.today;
  const id = pushSheet(ex.name, () => (
    <div class="list">
      <MenuRow icon="swap" label="Swap exercise" sub={past ? 'In this workout only' : 'Same muscle, today only or permanently'} onClick={() => { closeSheet(id); openSwap(session, entry, ex); }} />
      <MenuRow icon="body" label="Form tip & muscles" onClick={() => { closeSheet(id); openExerciseDetail(ex.id, session.date); }} />
      <MenuRow icon="edit" label="Notes" sub={[prefsFor(ex.id).note, entry.note].filter(Boolean).join(' · ') || 'Seat height, grip, how it felt'} onClick={() => { closeSheet(id); openNotes(session, entry, ex); }} />
      {ex.tracking !== 'duration_distance' && (
        <MenuRow icon="clock" label="Rest time & sides" sub={`Rest ${fmtRest(restFor(ex.id))}`} onClick={() => { closeSheet(id); openExerciseSettings(ex); }} />
      )}
      <MenuRow icon="file" label="Variant tag" sub={entry.variant ? entry.variant : 'e.g. wide grip or rope'} onClick={() => { closeSheet(id); openVariant(session, entry); }} />
      <MenuRow icon="trash" label={past ? 'Remove from this workout' : 'Remove from today'} danger onClick={() => {
        if (entry.sets.some(s => s.done) && !confirmDialog('This removes the logged sets for this exercise. Continue?')) return;
        session.entries = session.entries.filter(e => e !== entry);
        void saveSession(session); closeSheet(id);
      }} />
    </div>
  ));
}

function openVariant(session: Session, entry: Entry) {
  const known = new Set<string>(['smith', 'wide grip', 'close grip', 'rope']);
  for (const s of state.sessions.values()) for (const e of s.entries) if (e.exerciseId === entry.exerciseId && e.variant) known.add(e.variant);
  let text = entry.variant ?? '';
  const id = pushSheet('Variant tag', () => (
    <div class="stack">
      <p class="dim small" style={{ margin: 0 }}>History and prefills only compare sessions with the same tag.</p>
      <input class="text" value={text} placeholder="Custom tag" onInput={e => { text = (e.target as HTMLInputElement).value; }} />
      <div class="row gap wrap">
        {[...known].map(k => <button key={k} class={`pill ${entry.variant === k ? 'on' : ''}`} onClick={() => { entry.variant = k; void saveSession(session); closeSheet(id); }}>{k}</button>)}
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
      if (session.date !== state.today) { doSwap(session, entry, picked, false); popSheet(); return; }
      const id = pushSheet(`Swap in ${picked.name}`, () => (
        <div class="stack">
          <p class="dim small" style={{ margin: 0 }}>{ex.name} keeps its history. New sets log under {picked.name}.</p>
          <button class="btn primary block" onClick={() => { doSwap(session, entry, picked, false); closeSheet(id); popSheet(); }}>Just today</button>
          <button class="btn outline block" onClick={() => { doSwap(session, entry, picked, true); closeSheet(id); popSheet(); }}>Make permanent</button>
        </div>
      ));
    }
  });
}

function doSwap(session: Session, entry: Entry, picked: Exercise, permanent: boolean) {
  const idx = session.entries.indexOf(entry);
  const fresh = makeEntry(picked, entry.extra);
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
  toast(permanent ? `${picked.name} is now in the template` : `Swapped in ${picked.name}`);
}
