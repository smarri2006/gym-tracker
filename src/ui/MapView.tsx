import { useState } from 'preact/hooks';
import { useStore, regions, regionById, seed, bankList, todaySession } from '../store';
import { scoreRegions, regionStatus, gapAlerts, neverLogged, type RangeStatus } from '../logic/scoring';
import { fmtDate, addDays } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { MuscleMap, statusFill } from './MuscleMap';
import { openExerciseDetail } from './Bank';
import { addToSession } from './Today';
import { Icon } from './icons';

const STATUS_TEXT: Record<RangeStatus, string> = { under: 'Below range', in: 'In range', over: 'Above range', neutral: 'Optional' };

export function MapView() {
  const st = useStore();
  const [sel, setSel] = useState<string | null>(null);
  const days = seed.defaultTargets.windowDays;
  const sessions = [...st.sessions.values()];
  const scores = scoreRegions(sessions, st.exercises, st.today, days);
  const { ranges, optionalRegions } = st.settings;
  const score = (id: string) => scores[id]?.score ?? 0;
  const status = (id: string) => regionStatus(score(id), ranges[id], optionalRegions.includes(id));
  const fillFor = (id: string) => statusFill(score(id), ranges[id], status(id));

  const today = todaySession();
  const tpl = st.templates.get(today.dayType);
  const programmed = st.split.days.flatMap(d => st.templates.get(d)?.main ?? []);
  // of several versions (dumbbell, machine, cable), suggest the one already in the split or the log
  const known = new Set([...programmed, ...st.split.days.flatMap(d => st.templates.get(d)?.extras ?? []), ...sessions.flatMap(s => s.entries.filter(e => e.sets.some(x => x.done)).map(e => e.exerciseId))]);
  const alerts = gapAlerts(regions, scores, ranges, optionalRegions, bankList(), [...(tpl?.extras ?? []), ...(tpl?.main ?? [])], known);
  const never = neverLogged(programmed, sessions, st.exercises);
  const inRange = regions.filter(r => status(r.id) === 'in').length;

  const selRegion = sel ? regionById.get(sel) : null;
  const selScore = sel ? scores[sel] : undefined;

  return (
    <div class="view">
      <header>
        <div class="over">{fmtDate(addDays(st.today, -(days - 1)))} – today · last {days} days</div>
        <h1>Muscle map</h1>
      </header>

      <div class="stack">
        <MuscleMap fillFor={fillFor} onRegion={id => setSel(id === sel ? null : id)} selected={sel} />
        <div class="legend">
          <span><i class="sw rest" />Not trained</span>
          <span><i class="sw building" />Building</span>
          <span><i class="sw in" />In range</span>
          <span><i class="sw over" />Above</span>
        </div>
      </div>

      {selRegion ? (
        <div class="region-card">
          <div class="row between">
            <div class="over">{STATUS_TEXT[status(selRegion.id)]}</div>
            <button class="icon-btn" aria-label="Close" onClick={() => setSel(null)}><Icon name="x" size={18} /></button>
          </div>
          <h2>{selRegion.name}</h2>
          <RangeMeter value={score(selRegion.id)} range={ranges[selRegion.id]} status={status(selRegion.id)} />
          <div class="list">
            {!selScore?.contributions.length && <div class="muted small" style={{ padding: '8px 0' }}>No working sets in this window.</div>}
            {selScore?.contributions.map((c, i) => (
              <button key={i} class="item" onClick={() => openExerciseDetail(c.exerciseId)}>
                <div class="item-main">
                  <span class="over small">{fmtDate(c.date)}</span>
                  <span class="item-title">{st.exercises.get(c.exerciseId)?.name ?? c.exerciseId}</span>
                </div>
                <span class="item-side num">{c.sets} × {c.weight} = {fmtNum(c.score)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div class="notice"><Icon name="info" class="icon" />Tap a muscle to see which sets counted. {inRange} of {regions.length} regions are in range.</div>
      )}

      {alerts.length > 0 && (
        <section class="section">
          <div class="label">Gaps</div>
          <div class="list">
            {alerts.map(a => (
              <div class="item" key={a.regionId}>
                <button class="item-main link-reset" onClick={() => (a.suggestion ? openExerciseDetail(a.suggestion.id) : setSel(a.regionId))}>
                  <span class="over small">{a.regionName.replace(/\s*\(.*\)$/, '')} · {fmtNum(a.score)} of {a.min} sets</span>
                  <span class="item-title">{a.suggestion ? <>Try {a.suggestion.name}</> : 'No suggestion'}</span>
                </button>
                {a.suggestion && today.dayType !== 'rest' && (
                  <button class="add-btn" aria-label={`Add ${a.suggestion.name} to today`} onClick={() => addToSession(a.suggestion!, true)}><Icon name="plus" size={20} /></button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {never.length > 0 && (
        <section class="section">
          <div class="label">Programmed, never logged</div>
          <div class="row gap wrap">
            {never.map(id => <button class="pill" key={id} onClick={() => openExerciseDetail(id)}>{st.exercises.get(id)?.name ?? id}</button>)}
          </div>
        </section>
      )}

      <section class="section">
        <div class="label">All regions</div>
        <div class="list">
          {regions.map(r => (
            <button class="item" key={r.id} onClick={() => { setSel(r.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              <i class={`sw ${swClass(status(r.id), score(r.id))}`} />
              <span class="item-main"><span class="item-title" style={{ fontSize: '1rem' }}>{r.name}</span></span>
              <span class="item-side num">{fmtNum(score(r.id))} <span class="muted">/ {ranges[r.id]?.join('–')}</span></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function swClass(s: RangeStatus, score: number) {
  if (s === 'neutral' || score === 0) return 'rest';
  return s === 'under' ? 'building' : s;
}

export function RangeMeter(props: { value: number; range?: [number, number]; status: RangeStatus }) {
  const [lo, hi] = props.range ?? [0, 0];
  const max = Math.max(hi * 1.25, props.value, 1);
  const color = props.status === 'over' ? 'var(--over)' : props.status === 'in' ? 'var(--muscle)' : 'color-mix(in srgb, var(--muscle) 55%, var(--body))';
  return (
    <div class="stack tight">
      <div class="meter-sm" style={{ height: '8px' }}>
        <span style={{ left: `${(lo / max) * 100}%`, width: `${((hi - lo) / max) * 100}%`, background: '#2b1c1f' }} />
        <span style={{ width: `${(props.value / max) * 100}%`, background: color }} />
      </div>
      <div class="row between tiny muted num"><span>{fmtNum(props.value)} weighted sets</span><span>target {lo}–{hi}</span></div>
    </div>
  );
}
