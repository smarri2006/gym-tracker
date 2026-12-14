import { useState } from 'preact/hooks';

export interface Series { points: { x: number; y: number }[]; color: string; dashed?: boolean; dots?: boolean; area?: boolean; width?: number; label?: string }

let chartSeq = 0;

/** Minimal responsive line chart. x values are numeric (e.g. day index). */
export function LineChart(props: { series: Series[]; xLabels?: (x: number) => string; yUnit?: string; height?: number }) {
  const [uid] = useState(() => `ch${++chartSeq}`);
  const W = 340, H = props.height ?? 180, P = { l: 34, r: 6, t: 10, b: 22 };
  const all = props.series.flatMap(s => s.points);
  if (all.length === 0) return <div class="empty">No data yet.</div>;
  let x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x));
  let y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.1; y0 -= pad; y1 += pad;
  const sx = (x: number) => P.l + ((x - x0) / (x1 - x0)) * (W - P.l - P.r);
  const sy = (y: number) => H - P.b - ((y - y0) / (y1 - y0)) * (H - P.t - P.b);
  const ticks = [y0 + pad, (y0 + y1) / 2, y1 - pad];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img">
      {ticks.map(t => (
        <g key={t}>
          <line x1={P.l} x2={W - P.r} y1={sy(t)} y2={sy(t)} class="grid" />
          <text x={P.l - 6} y={sy(t) + 3} text-anchor="end" class="axis">{Math.round(t * 10) / 10}</text>
        </g>
      ))}
      {props.xLabels && [x0, x1].map((x, i) => (
        <text key={i} x={sx(x)} y={H - 6} text-anchor={i ? 'end' : 'start'} class="axis">{props.xLabels!(x)}</text>
      ))}
      {props.series.map((s, i) => {
        const pts = s.points.map(p => `${sx(p.x)},${sy(p.y)}`);
        return (
          <g key={i}>
            {s.area && s.points.length > 1 && (
              <>
                <defs>
                  <linearGradient id={`${uid}-a${i}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color={s.color} stop-opacity="0.28" />
                    <stop offset="1" stop-color={s.color} stop-opacity="0" />
                  </linearGradient>
                </defs>
                <polygon fill={`url(#${uid}-a${i})`} points={`${sx(s.points[0].x)},${H - P.b} ${pts.join(' ')} ${sx(s.points[s.points.length - 1].x)},${H - P.b}`} />
              </>
            )}
            <polyline fill="none" stroke={s.color} stroke-width={s.width ?? 2} stroke-linecap="round" stroke-linejoin="round" stroke-dasharray={s.dashed ? '4 5' : undefined}
              points={pts.join(' ')} />
            {s.dots && s.points.map((p, k) => <circle key={k} cx={sx(p.x)} cy={sy(p.y)} r="2.6" fill={s.color} stroke="var(--bg)" stroke-width="1" />)}
          </g>
        );
      })}
    </svg>
  );
}

export function Bars(props: { rows: { label: string; value: number; range?: [number, number]; status?: string }[] }) {
  const max = Math.max(1, ...props.rows.map(r => Math.max(r.value, r.range?.[1] ?? 0)));
  return (
    <div class="bars">
      {props.rows.map(r => (
        <div class="bar-row" key={r.label}>
          <span class="bar-label">{r.label}</span>
          <span class="bar-track">
            {r.range && <span class="bar-range" style={{ left: `${(r.range[0] / max) * 100}%`, width: `${((r.range[1] - r.range[0]) / max) * 100}%` }} />}
            <span class={`bar-fill ${r.status ?? ''}`} style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span class="bar-val">{Math.round(r.value * 10) / 10}</span>
        </div>
      ))}
    </div>
  );
}
