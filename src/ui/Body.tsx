import { useState } from 'preact/hooks';
import { useStore, putBodyweight, deleteBodyweight } from '../store';
import { movingAverage, trendSlope, weeklyChange } from '../logic/bodyweight';
import { mostFlexibleItem } from '../logic/diet';
import { addDays, daysBetween, fmtDate, isISODate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { NumField, toast, confirmDialog } from './common';
import { LineChart } from './Chart';

export function BodyView() {
  const st = useStore();
  const [w, setW] = useState<number | null>(null);
  const [date, setDate] = useState(st.today);
  const unit = st.settings.bodyweightUnit;
  const entries = st.bodyweight;
  const recent = entries.filter(e => e.date >= addDays(st.today, -89));
  const ma = movingAverage(entries).filter(p => p.date >= addDays(st.today, -89));
  const weekly = weeklyChange(entries, st.today);
  const slope = trendSlope(entries, st.today);
  const thr = st.settings.weeklyGainThreshold;
  const trim = thr != null && weekly != null && weekly > thr ? mostFlexibleItem(st.settings.diet.items) : undefined;

  const origin = recent[0]?.date ?? st.today;
  const x = (d: string) => daysBetween(origin, d);
  const trendStart = addDays(st.today, -20);
  const lastMa = ma[ma.length - 1];
  const trendPts = slope != null && lastMa
    ? [{ x: x(trendStart < origin ? origin : trendStart), y: lastMa.avg - slope * daysBetween(trendStart < origin ? origin : trendStart, lastMa.date) }, { x: x(lastMa.date), y: lastMa.avg }]
    : [];

  return (
    <div class="view">
      <h1>Bodyweight</h1>
      <div class="card stack">
        <div class="grid2">
          <label>Weight ({unit})<NumField kind="bodyweight" value={w} onChange={setW} /></label>
          <label>Date<input class="text" type="date" value={date} max={st.today} onChange={e => setDate((e.target as HTMLInputElement).value)} /></label>
        </div>
        <button class="btn primary" disabled={w === null} onClick={async () => {
          if (w === null || !isISODate(date) || date > st.today) { toast('Check weight and date.'); return; }
          await putBodyweight({ date, weight: w }); setW(null); toast('Logged.');
        }}>Log weight</button>
      </div>

      <div class="card">
        <div class="row between">
          <div><div class="muted small">7-day average</div><b>{lastMa ? `${fmtNum(lastMa.avg, 1)} ${unit}` : '—'}</b></div>
          <div class="right"><div class="muted small">Trend / week</div><b>{weekly != null ? `${weekly > 0 ? '+' : ''}${fmtNum(weekly, 2)} ${unit}` : 'need more data'}</b></div>
        </div>
        <LineChart
          xLabels={d => fmtDate(addDays(origin, d))}
          series={[
            { points: recent.map(e => ({ x: x(e.date), y: e.weight })), color: 'var(--muted)', dots: true },
            { points: ma.map(p => ({ x: x(p.date), y: p.avg })), color: 'var(--accent)' },
            { points: trendPts, color: 'var(--over)', dashed: true }
          ]}
        />
        <div class="legend"><span class="sw muted-sw" /> entries <span class="sw accent" /> 7-day avg <span class="sw over" /> trend</div>
      </div>

      {trim && (
        <div class="banner warn">
          Gaining about {fmtNum(weekly!, 2)} {unit}/week, above your {thr} {unit} threshold. Consider trimming "{trim.label}" ({trim.kcal} kcal).
        </div>
      )}

      {entries.length > 0 && (
        <div class="card">
          <h3>Entries</h3>
          {[...entries].reverse().slice(0, 30).map(e => (
            <div class="list-row" key={e.date}>
              <span>{fmtDate(e.date)}</span>
              <span>{fmtNum(e.weight, 1)} {unit} <button class="icon-btn" aria-label={`Delete ${e.date}`} onClick={() => confirmDialog('Delete this entry?') && deleteBodyweight(e.date)}>✕</button></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
