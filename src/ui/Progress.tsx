import { useState } from 'preact/hooks';
import { useStore, state, regions, seed, deleteSession, hasLoggedWork } from '../store';
import { entryVolume, topSet, workingSets } from '../logic/sets';
import { scoreRegions, regionStatus } from '../logic/scoring';
import { addDays, daysBetween, fmtDate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { LineChart, Bars } from './Chart';
import { pushSheet, closeSheet, confirmDialog } from './common';
import { summarize } from './Today';
import { Icon } from './icons';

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

  const best = points.reduce<typeof points[number] | null>((b, p) => (!b || (p.top!.weight ?? 0) > (b.top!.weight ?? 0) ? p : b), null);
  const latest = points[points.length - 1];
  const unit = st.settings.weightUnit;

  return (
    <div class="view">
      <header class="page-head">
        <div class="grow">
          <div class="over">{sessions.length} sessions logged</div>
          <h1>Progress</h1>
        </div>
        <label class="pill">
          <select value={profile} aria-label="Gym profile" onChange={e => setProfile((e.target as HTMLSelectElement).value)}>
            <option value="">All gyms</option>
            {st.settings.gymProfiles.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <Icon name="chevronDown" size={14} class="muted" />
        </label>
      </header>
      <div class="seg">
        {(['exercise', 'muscles', 'sessions'] as const).map(t => <button key={t} class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>

      {tab === 'exercise' && (
        loggedIds.length === 0 ? <div class="empty">Log a few sets and your progress shows up here.</div> : (
          <>
            <div class="stack tight">
              <select class="select" value={id} onChange={e => { setExId((e.target as HTMLSelectElement).value); setVariant('*'); }} aria-label="Exercise">
                {loggedIds.map(i => <option key={i} value={i}>{st.exercises.get(i)?.name ?? i}</option>)}
              </select>
              {variants.length > 1 && (
                <select class="select" value={variant} onChange={e => setVariant((e.target as HTMLSelectElement).value)} aria-label="Variant">
                  <option value="*">All variants</option>
                  {variants.map(v => <option key={v} value={v}>{v || 'No tag'}</option>)}
                </select>
              )}
            </div>
            {latest && (
              <div class="row between" style={{ alignItems: 'flex-end' }}>
                <div>
                  <div class="label">Latest top set</div>
                  <div><span class="hero-num num">{fmtNum(latest.top!.weight) || '0'}</span><span class="hero-unit">{unit} × {latest.top!.reps}</span></div>
                </div>
                {best && (
                  <div class="right">
                    <div class="label">Best</div>
                    <div class="serif num" style={{ fontSize: '1.5rem', color: 'var(--accent)' }}>{fmtNum(best.top!.weight)}<span class="muted small"> {unit} × {best.top!.reps}</span></div>
                  </div>
                )}
              </div>
            )}
            <section class="section">
              <span class="label">Top set weight</span>
              <LineChart xLabels={d => fmtDate(addDays(origin, d))}
                series={[{ points: points.map(p => ({ x: daysBetween(origin, p.date), y: p.top!.weight ?? 0 })), color: 'var(--accent)', dots: true, area: true, width: 2.2 }]} />
            </section>
            {ex?.tracking === 'weight_reps' && (
              <section class="section">
                <span class="label">Volume per session</span>
                <LineChart xLabels={d => fmtDate(addDays(origin, d))} height={140}
                  series={[{ points: points.map(p => ({ x: daysBetween(origin, p.date), y: p.vol })), color: 'var(--accent-hi)', dots: true, width: 1.8 }]} />
              </section>
            )}
            <section class="section">
              <span class="label">History</span>
              <div class="list">
                {[...points].reverse().slice(0, 30).map((p, i) => (
                  <div class="item" key={i} style={{ minHeight: '54px' }}>
                    <span class="item-main">
                      <span class="dim">{fmtDate(p.date)}</span>
                      <span class="muted tiny">{p.profile}{p.variant ? ` · ${p.variant}` : ''}{p.vol ? ` · volume ${fmtNum(p.vol)}` : ''}</span>
                    </span>
                    <span class="serif num" style={{ fontSize: '1.1rem' }}>{fmtNum(p.top!.weight) || 'BW'} × {p.top!.reps}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )
      )}

      {tab === 'muscles' && (
        <>
          <section class="section">
            <div class="row between"><span class="label">This cycle</span><span class="muted tiny">weighted sets, last {W} days</span></div>
            <Bars rows={regions.map(r => {
              const v = scoreSets[0][r.id]?.score ?? 0;
              return { label: r.name.replace(/\s*\(.*\)$/, ''), value: v, range: ranges[r.id], status: regionStatus(v, ranges[r.id], optionalRegions.includes(r.id)) };
            })} />
            <div class="legend"><span><i class="sw building" />Building</span><span><i class="sw in" />In range</span><span><i class="sw over" />Above</span><span><i class="sw rest" style={{ background: '#2b1c1f' }} />Target</span></div>
          </section>
          <section class="section">
            <span class="label">Previous cycles</span>
            <table class="table">
              <thead><tr><th>Region</th>{windows.map((w, k) => <th key={k}>{k === 0 ? 'Now' : `−${k}`}</th>)}</tr></thead>
              <tbody>
                {regions.map(r => (
                  <tr key={r.id}><td>{r.name.replace(/\s*\(.*\)$/, '')}</td>{scoreSets.map((s, k) => <td key={k}>{fmtNum(s[r.id]?.score ?? 0) || '·'}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === 'sessions' && (
        <div class="list">
          {sessions.length === 0 && <div class="empty">No sessions yet.</div>}
          {[...sessions].reverse().filter(s => !profile || s.profile === profile).slice(0, 60).map(s => (
            <button class="item" key={s.date} onClick={() => openSession(s.date)}>
              <span class="item-main">
                <span class="over small">{fmtDate(s.date)}</span>
                <span class="item-title">{st.templates.get(s.dayType)?.name ?? s.dayType}</span>
                <span class="muted tiny">{s.profile} · {s.entries.filter(e => e.cardio?.done || workingSets(e, st.exercises.get(e.exerciseId)).length).length} exercises{s.source === 'import' ? ' · imported' : ''}</span>
              </span>
              <Icon name="chevronRight" size={18} class="chev" />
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
        <div class="over">{st.templates.get(s.dayType)?.name ?? s.dayType} · {s.profile}</div>
        <div class="list">
          {s.entries.map(e => {
            const ex = st.exercises.get(e.exerciseId);
            const txt = summarize(e, ex);
            return txt ? (
              <div key={e.uid} class="item" style={{ alignItems: 'flex-start' }}>
                <span class="item-main">
                  <span class="item-title" style={{ fontSize: '1.05rem' }}>{ex?.name ?? e.exerciseId}</span>
                  {e.variant && <span class="muted tiny">{e.variant}</span>}
                  <span class="dim small num">{txt}</span>
                </span>
              </div>
            ) : null;
          })}
        </div>
        {date !== st.today && (
          <button class="btn ghost" style={{ color: 'var(--danger)' }} onClick={async () => {
            if (!confirmDialog('Delete this whole session? This cannot be undone (unless you have a backup).')) return;
            await deleteSession(date); closeSheet(id);
          }}>Delete session</button>
        )}
      </div>
    );
  });
}

