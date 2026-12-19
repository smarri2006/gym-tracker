import type { Session } from '../types';
import { dayChoices, deleteSession, saveSession, state, useStore } from '../store';
import { fmtDate } from '../logic/dates';
import { hasStarted } from '../logic/sets';
import { closeSheet, confirmDialog, pushSheet } from './common';
import { openBank } from './Bank';
import { EntryList } from './Today';
import { Icon } from './icons';

/** Edit a past workout in place. Changes save as they are made; the cycle position is not affected. */
export function openEditSession(date: string, onDeleted?: () => void) {
  const id = pushSheet(`Edit · ${fmtDate(date)}`, () => (
    <SessionEditor date={date} onClose={() => closeSheet(id)} onDelete={async () => {
      if (!confirmDialog('Delete this whole workout? This cannot be undone (unless you have a backup).')) return;
      await deleteSession(date);
      closeSheet(id);
      onDeleted?.();
    }} />
  ));
}

function SessionEditor(props: { date: string; onClose: () => void; onDelete: () => void }) {
  const st = useStore();
  const s = st.sessions.get(props.date);
  if (!s) return <div class="muted">Deleted.</div>;
  const save = (patch: Partial<Session> = {}) => void saveSession(Object.assign(s, patch));
  const unticked = s.entries.reduce((a, e) => a + e.sets.filter(x => !x.done && (x.weight !== null || x.reps !== null)).length, 0);
  return (
    <div class="stack" style={{ gap: '16px' }}>
      <div class="grid2">
        <label class="field">Day
          <select class="select" value={s.dayType} onChange={e => save({ dayType: (e.target as HTMLSelectElement).value })}>
            {[...new Set([...dayChoices(), s.dayType])].map(d => <option key={d} value={d}>{d === 'rest' ? 'Rest' : st.templates.get(d)?.name ?? d}</option>)}
          </select>
        </label>
        <label class="field">Gym
          <select class="select" value={s.profile} onChange={e => save({ profile: (e.target as HTMLSelectElement).value })}>
            {[...new Set([...st.settings.gymProfiles, s.profile])].map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      </div>
      <div><EntryList session={s} onChange={() => save()} /></div>
      {unticked > 0 && <div class="cue"><Icon name="info" size={18} class="icon" />{unticked} filled {unticked === 1 ? 'set is' : 'sets are'} not ticked, so {unticked === 1 ? 'it does' : 'they do'} not count.</div>}
      {!hasStarted(s) && <div class="cue"><Icon name="info" size={18} class="icon" />Nothing is logged here, so this workout will not show in your history.</div>}
      <button class="btn outline" onClick={() => openBank({ mode: 'add', date: s.date })}><Icon name="plus" size={18} />Add exercise</button>
      <button class="btn primary block" onClick={props.onClose}>Done</button>
      <span class="muted tiny center">Changes save as you make them.</span>
      <button class="btn ghost" style={{ color: 'var(--danger)' }} onClick={props.onDelete}>Delete workout</button>
    </div>
  );
}
