import { useState } from 'preact/hooks';
import { useStore, regions, regionById, seed, bankList, todaySession } from '../store';
import { scoreRegions, regionStatus, gapAlerts, neverLogged } from '../logic/scoring';
import { fmtDate, addDays } from '../logic/dates';
import { MuscleMap, STATUS_COLORS } from './MuscleMap';
import { openExerciseDetail } from './Bank';
import { addToSession } from './Today';

export function MapView() {
  const st = useStore();
  const [sel, setSel] = useState<string | null>(null);
  const days = seed.defaultTargets.windowDays;
  const sessions = [...st.sessions.values()];
  const scores = scoreRegions(sessions, st.exercises, st.today, days);
  const { ranges, optionalRegions } = st.settings;
  const status = (id: string) => regionStatus(scores[id]?.score ?? 0, ranges[id], optionalRegions.includes(id));
  const fillFor = (id: string) => ({ color: STATUS_COLORS[status(id)] });

  const today = todaySession();
  const tpl = st.templates.get(today.dayType);
  const alerts = gapAlerts(regions, scores, ranges, optionalRegions, bankList(), [...(tpl?.extras ?? []), ...(tpl?.main ?? [])]);
  const programmed = [...st.templates.values()].flatMap(t => t.main);
  const never = neverLogged(programmed, sessions, st.exercises);

  const selRegion = sel ? regionById.get(sel) : null;
  const selScore = sel ? scores[sel] : undefined;

  return (
    <div class="view">
      <h1>Muscle map</h1>
      <div class="muted small">Weighted working sets, last {days} days ({fmtDate(addDays(st.today, -(days - 1)))} – today)</div>
      <MuscleMap fillFor={fillFor} onRegion={setSel} selected={sel} />
      <div class="legend">
        <span class="sw under" /> under <span class="sw in" /> in range <span class="sw over" /> over <span class="sw neutral" /> optional
      </div>

      {selRegion && (
        <div class="card">
          <div class="row between">
            <h3>{selRegion.name}</h3>
            <span class={`badge ${status(selRegion.id)}`}>{(selScore?.score ?? 0)} / {ranges[selRegion.id]?.join('–') ?? '—'}</span>
          </div>
          {!selScore?.contributions.length && <div class="muted small">No working sets in this window.</div>}
          {selScore?.contributions.map((c, i) => (
            <button key={i} class="list-row" onClick={() => openExerciseDetail(c.exerciseId)}>
              <span>{st.exercises.get(c.exerciseId)?.name ?? c.exerciseId}</span>
              <span class="muted small">{fmtDate(c.date)} · {c.sets} sets × {c.weight} = {c.score}</span>
            </button>
          ))}
        </div>
      )}

      {alerts.length > 0 && (
        <div class="card">
          <h3>Gaps</h3>
          {alerts.map(a => (
            <div class="gap-row" key={a.regionId}>
              <div><b>{shortName(a.regionName)}</b>: {a.score} sets (min {a.min}).
                {a.suggestion && <> Swap in <button class="link" onClick={() => openExerciseDetail(a.suggestion!.id)}>{a.suggestion.name}</button>?</>}
              </div>
              {a.suggestion && today.dayType !== 'rest' && (
                <button class="btn small-btn" onClick={() => addToSession(a.suggestion!, true)}>Add today</button>
              )}
            </div>
          ))}
        </div>
      )}

      {never.length > 0 && (
        <div class="card">
          <h3>Programmed but never logged</h3>
          <div class="row gap wrap">
            {never.map(id => <button class="chip" key={id} onClick={() => openExerciseDetail(id)}>{st.exercises.get(id)?.name ?? id}</button>)}
          </div>
        </div>
      )}

      <div class="card">
        <h3>All regions</h3>
        {regions.map(r => (
          <button class="list-row" key={r.id} onClick={() => setSel(r.id)}>
            <span><span class={`dot ${status(r.id)}`} /> {r.name}</span>
            <span class="muted small">{scores[r.id]?.score ?? 0} / {ranges[r.id]?.join('–')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function shortName(n: string) { return n.replace(/\s*\(.*\)$/, ''); }

