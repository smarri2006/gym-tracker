import { useState } from 'preact/hooks';
import { useStore, putBodyweight, deleteBodyweight } from '../store';
import { movingAverage, trendSlope, weeklyChange } from '../logic/bodyweight';
import { mostFlexibleItem, planned } from '../logic/diet';
import { addDays, daysBetween, fmtDate, isISODate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { NumField, toast, confirmDialog } from './common';
import { LineChart } from './Chart';
import { Icon } from './icons';

export function BodyView() {
  const st = useStore();
  const [w, setW] = useState<number | null>(null);
  const today = st.dietToday; // the calendar date, also while a late workout is still open
  const [picked, setDate] = useState<string | null>(null);
  const date = picked ?? today;
  const [showAll, setShowAll] = useState(false);
  const unit = st.settings.bodyweightUnit;
  const entries = st.bodyweight;
  const recent = entries.filter(e => e.date >= addDays(today, -89));
  const ma = movingAverage(entries).filter(p => p.date >= addDays(today, -89));
  const weekly = weeklyChange(entries, today);
  const slope = trendSlope(entries, today);
  const thr = st.settings.weeklyGainThreshold;
  const trim = st.settings.trackDiet && thr != null && weekly != null && weekly > thr ? mostFlexibleItem(st.settings.diet.items) : undefined;
  const loggedToday = entries.some(e => e.date === today);

  const origin = recent[0]?.date ?? today;
  const x = (d: string) => daysBetween(origin, d);
  const trendStart = addDays(today, -20);
  const lastMa = ma[ma.length - 1];
  const trendPts = slope != null && lastMa
    ? [{ x: x(trendStart < origin ? origin : trendStart), y: lastMa.avg - slope * daysBetween(trendStart < origin ? origin : trendStart, lastMa.date) }, { x: x(lastMa.date), y: lastMa.avg }]
    : [];
  const list = [...entries].reverse();

  return (
    <div class="view">
      <header>
        <div class="over">Bodyweight</div>
        <h1>Weight</h1>
      </header>

      {entries.length === 0 && (
        <div class="empty">Log your first weigh-in below. A 7-day average and weekly trend show up here after a few entries.</div>
      )}

      {entries.length > 0 && <>
      <div class="row between" style={{ alignItems: 'flex-end' }}>
        <div>
          <div class="label">7-day average</div>
          <div><span class="hero-num num">{lastMa ? fmtNum(lastMa.avg, 1) : '—'}</span><span class="hero-unit">{unit}</span></div>
        </div>
        <div class="right">
          <div class="label">Per week</div>
          <div class="serif num" style={{ fontSize: '1.5rem', color: weekly != null && thr != null && weekly > thr ? 'var(--accent)' : 'var(--text)' }}>
            {weekly != null ? `${weekly > 0 ? '+' : ''}${fmtNum(weekly, 2)}` : '—'}
            <span class="muted small"> {weekly != null ? unit : 'need more data'}</span>
          </div>
        </div>
      </div>

      <div class="stack tight">
        <LineChart
          height={190}
          xLabels={d => fmtDate(addDays(origin, d))}
          series={[
            { points: recent.map(e => ({ x: x(e.date), y: e.weight })), color: 'var(--muted)', dots: true, width: 0 },
            { points: ma.map(p => ({ x: x(p.date), y: p.avg })), color: 'var(--accent)', area: true, width: 2.4 },
            { points: trendPts, color: 'var(--accent-hi)', dashed: true, width: 1.6 }
          ]}
        />
        {recent.length > 0 && <div class="legend"><span><i class="sw line" style={{ background: 'var(--muted)' }} />Entries</span><span><i class="sw accent" />7-day avg</span><span><i class="sw line" style={{ background: 'var(--accent-hi)' }} />Trend</span></div>}
      </div>
      </>}

      {trim && (
        <div class="notice warn">
          <Icon name="info" class="icon" />
          <span>Gaining about {fmtNum(weekly!, 2)} {unit} a week, above your {thr} {unit} threshold. Consider trimming {trim.label} ({fmtNum(planned(trim).kcal, 0)} kcal).</span>
        </div>
      )}

      <section class="section">
        <span class="label">{loggedToday ? 'Add another entry' : 'Log today'}</span>
        <div class="panel stack">
          <div class="grid2">
            <label class="field">Weight ({unit})<NumField kind="bodyweight" value={w} onChange={setW} placeholder={lastMa ? fmtNum(lastMa.avg, 1) : ''} /></label>
            <label class="field">Date<input class="text" type="date" value={date} max={today} onChange={e => setDate((e.target as HTMLInputElement).value)} /></label>
          </div>
          <button class="btn primary block" disabled={w === null} onClick={async () => {
            if (w === null || !isISODate(date) || date > today) { toast('Check weight and date'); return; }
            await putBodyweight({ date, weight: w }); setW(null); toast('Logged');
          }}>Log weight</button>
        </div>
      </section>

      {list.length > 0 && (
        <section class="section">
          <span class="label">History</span>
          <div class="list">
            {list.slice(0, showAll ? 120 : 7).map(e => (
              <div class="item" key={e.date} style={{ minHeight: '52px' }}>
                <span class="item-main"><span class="dim">{fmtDate(e.date)}</span></span>
                <span class="serif num" style={{ fontSize: '1.1rem' }}>{fmtNum(e.weight, 1)} <span class="muted small">{unit}</span></span>
                <button class="icon-btn" aria-label={`Delete ${e.date}`} onClick={() => confirmDialog('Delete this entry?') && deleteBodyweight(e.date)}><Icon name="trash" size={18} class="muted" /></button>
              </div>
            ))}
          </div>
          {list.length > 7 && <button class="btn ghost sm" style={{ alignSelf: 'center' }} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : `Show all ${list.length}`}</button>}
        </section>
      )}
    </div>
  );
}
