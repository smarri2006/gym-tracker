import { useState } from 'preact/hooks';
import { useStore, state, regions, seed, deleteSession, hasLoggedWork } from '../store';
import { entryVolume, topSet, workingSets } from '../logic/sets';
import { scoreRegions, regionStatus } from '../logic/scoring';
import { addDays, daysBetween, fmtDate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { LineChart, Bars } from './Chart';
import { pushSheet, closeSheet, confirmDialog } from './common';
import { summarize } from './Today';

export function ProgressView() {
  const st = useStore();
  const sessions = [...st.sessions.values()].filter(hasLoggedWork).sort((a, b) => (a.date < b.date ? -1 : 1));
  const loggedIds = [...new Set(sessions.flatMap(s => s.entries.filter(e => workingSets(e, st.exercises.get(e.exerciseId)).length).map(e => e.exerciseId)))]
    .filter(id => st.exercises.get(id)?.tracking !== 'duration_distance')
    .sort((a, b) => (st.exercises.get(a)?.name ?? a).localeCompare(st.exercises.get(b)?.name ?? b));
  const [exId, setExId] = useState<string>('');
  const [profile, setProfile] = useState<string>('');
  const [variant, setVariant] = useState<string>('*');
  const [tab, setTab] = useState<'exercise' | 'muscles' | 'sessions'>('exercise');

  const id = exId || loggedIds[0] || '';
  const ex = st.exercises.get(id);
  const points = sessions
    .filter(s => !profile || s.profile === profile)
    .flatMap(s => s.entries.filter(e => e.exerciseId === id && (variant === '*' || (e.variant ?? '') === variant)).map(e => ({ s, e })))
    .map(({ s, e }) => ({ date: s.date, top: topSet(e, ex), vol: entryVolume(e, ex), profile: s.profile, variant: e.variant }))
    .filter(p => p.top);
  const variants = [...new Set(sessions.flatMap(s => s.entries.filter(e => e.exerciseId === id).map(e => e.variant ?? '')))];
  const origin = points[0]?.date ?? st.today;

  // muscle volume per 8-day window, last 4 windows
  const W = seed.defaultTargets.windowDays;
  const windows = [0, 1, 2, 3].map(k => addDays(st.today, -k * W));
  const scoreSets = windows.map(end => scoreRegions(sessions.filter(s => !profile || s.profile === profile), st.exercises, end, W));
  const { ranges, optionalRegions } = st.settings;

  return (
    <div class="view">
      <h1>Progress</h1>
      <div class="seg wide">
        {(['exercise', 'muscles', 'sessions'] as const).map(t => <button key={t} class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      <label class="chip select-chip">
        <span class="muted">Gym:</span>
        <select value={profile} onChange={e => setProfile((e.target as HTMLSelectElement).value)}>
          <option value="">All</option>
          {st.settings.gymProfiles.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>

      {tab === 'exercise' && (
        loggedIds.length === 0 ? <div class="empty">Log some sets to see progress.</div> : (
          <>
            <select class="select" value={id} onChange={e => { setExId((e.target as HTMLSelectElement).value); setVariant('*'); }} aria-label="Exercise">
              {loggedIds.map(i => <option key={i} value={i}>{st.exercises.get(i)?.name ?? i}</option>)}
            </select>
            {variants.length > 1 && (
              <select class="select" value={variant} onChange={e => setVariant((e.target as HTMLSelectElement).value)} aria-label="Variant">
                <option value="*">All variants</option>
                {variants.map(v => <option key={v} value={v}>{v || '(no tag)'}</option>)}
              </select>
            )}
            <div class="card">
              <h3>Top set weight</h3>
              <LineChart xLabels={d => fmtDate(addDays(origin, d))}
                series={[{ points: points.map(p => ({ x: daysBetween(origin, p.date), y: p.top!.weight ?? 0 })), color: 'var(--accent)', dots: true }]} />
            </div>
            {ex?.tracking === 'weight_reps' && (
              <div class="card">
                <h3>Volume per session</h3>
                <LineChart xLabels={d => fmtDate(addDays(origin, d))}
                  series={[{ points: points.map(p => ({ x: daysBetween(origin, p.date), y: p.vol })), color: 'var(--in)', dots: true }]} />
              </div>
            )}
            <div class="card">
              <h3>History</h3>
              {[...points].reverse().map((p, i) => (
                <div class="list-row" key={i}>
                  <span>{fmtDate(p.date)} <span class="muted small">{p.profile}{p.variant ? ` · ${p.variant}` : ''}</span></span>
                  <span>{fmtNum(p.top!.weight)} × {p.top!.reps}{p.vol ? <span class="muted small"> · vol {fmtNum(p.vol)}</span> : null}</span>
                </div>
              ))}
            </div>
          </>
        )
      )}

      {tab === 'muscles' && (
        <>
          <div class="card">
            <h3>This cycle ({W} days)</h3>
            <Bars rows={regions.map(r => {
              const v = scoreSets[0][r.id]?.score ?? 0;
              return { label: r.name.replace(/\s*\(.*\)$/, ''), value: v, range: ranges[r.id], status: regionStatus(v, ranges[r.id], optionalRegions.includes(r.id)) };
            })} />
          </div>
          <div class="card">
            <h3>Previous cycles</h3>
            <table class="table">
              <thead><tr><th>Region</th>{windows.map((w, k) => <th key={k}>{k === 0 ? 'now' : `−${k}`}</th>)}</tr></thead>
              <tbody>
                {regions.map(r => (
                  <tr key={r.id}><td>{r.name.replace(/\s*\(.*\)$/, '')}</td>{scoreSets.map((s, k) => <td key={k}>{fmtNum(s[r.id]?.score ?? 0)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'sessions' && (
        <div class="card">
          {sessions.length === 0 && <div class="muted">No sessions yet.</div>}
          {[...sessions].reverse().filter(s => !profile || s.profile === profile).slice(0, 60).map(s => (
            <button class="list-row" key={s.date} onClick={() => openSession(s.date)}>
              <span>{fmtDate(s.date)} · {st.templates.get(s.dayType)?.name ?? s.dayType}</span>
              <span class="muted small">{s.profile}{s.source === 'import' ? ' · imported' : ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function openSession(date: string) {
  const id = pushSheet(fmtDate(date), () => {
    const st = state;
    const s = st.sessions.get(date);
    if (!s) return <div class="muted">Deleted.</div>;
    return (
      <div class="stack">
        <div class="muted small">{s.profile} · {st.templates.get(s.dayType)?.name ?? s.dayType}</div>
        {s.entries.map(e => {
          const ex = st.exercises.get(e.exerciseId);
          const txt = summarize(e, ex);
          return txt ? <div key={e.uid} class="list-row"><span>{ex?.name ?? e.exerciseId}{e.variant ? ` (${e.variant})` : ''}</span><span class="small">{txt}</span></div> : null;
        })}
        {date !== st.today && (
          <button class="btn danger" onClick={async () => {
            if (!confirmDialog('Delete this whole session? This cannot be undone (unless you have a backup).')) return;
            await deleteSession(date); closeSheet(id);
          }}>Delete session</button>
        )}
      </div>
    );
  });
}

