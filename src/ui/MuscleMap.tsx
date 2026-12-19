import { useMemo } from 'preact/hooks';
import { FIGURES, type Shape } from './bodyShapes';
import { useStore } from '../store';
import type { RangeStatus } from '../logic/scoring';

export type Fill = { color: string };

let instance = 0;
const MIRROR = 'matrix(-1 0 0 1 200 0)';

/**
 * Front and back anatomical figures side by side. `fillFor(regionId)` sets the
 * colour of each muscle region (null = resting muscle); `onRegion` makes them tappable.
 */
export function MuscleMap(props: {
  fillFor: (region: string) => Fill | null;
  onRegion?: (region: string) => void;
  selected?: string | null;
  small?: boolean;
  labels?: boolean;
}) {
  const uid = useMemo(() => `mm${++instance}`, []);
  const body = FIGURES[useStore().settings.gender === 'female' ? 'female' : 'male'];
  const labels = props.labels !== false && !props.small;

  const shape = (s: Shape, key: string) => {
    if (s.kind === 'tendon') return <path key={key} d={s.d} class="mm-tendon" />;
    if (s.kind === 'bone') return <path key={key} d={s.d} class="mm-bone" />;
    if (s.kind === 'deco') return <path key={key} d={s.d} class="mm-deco" />;
    if (s.kind === 'crease') return <path key={key} d={s.d} class="mm-crease" />;
    if (s.kind === 'hair') return <path key={key} d={s.d} class="mm-hair" />;
    const f = props.fillFor(s.region!);
    const tappable = !!props.onRegion;
    return (
      <path
        key={key}
        d={s.d}
        data-region={s.region}
        class={`mm-muscle ${tappable ? 'tappable' : ''} ${props.selected === s.region ? 'selected' : ''}`}
        style={{ fill: f?.color ?? 'var(--muscle-rest)' }}
        onClick={tappable ? () => props.onRegion!(s.region!) : undefined}
      />
    );
  };
  const sheen = (s: Shape, key: string) => (s.kind === 'tendon' || s.kind === 'crease' || s.kind === 'bone' || s.kind === 'hair' ? null : <path key={key} d={s.d} fill={`url(#${uid}-sheen)`} class="mm-sheen" />);

  const fig = (shapes: Shape[], dx: number, label: string) => (
    <g transform={`translate(${dx} 0)`}>
      <path d={body.silhouette} class="mm-body" />
      {[false, true].map(mirror => (
        <g key={String(mirror)} transform={mirror ? MIRROR : undefined}>
          {shapes.map((s, i) => shape(s, `s${i}`))}
          {shapes.map((s, i) => sheen(s, `h${i}`))}
        </g>
      ))}
      {/* selected region outline drawn last so it sits on top */}
      {props.selected && [false, true].map(mirror => (
        <g key={`sel${mirror}`} transform={mirror ? MIRROR : undefined} pointer-events="none">
          {shapes.filter(s => s.region === props.selected).map((s, i) => <path key={i} d={s.d} class="mm-outline" />)}
        </g>
      ))}
      {labels && <text x="100" y="444" text-anchor="middle" class="mm-label">{label}</text>}
    </g>
  );

  return (
    <svg class={`muscle-map ${props.small ? 'small' : ''}`} viewBox={`0 0 400 ${labels ? 452 : 424}`} role="img" aria-label="Muscle map, front and back">
      <defs>
        <radialGradient id={`${uid}-sheen`} cx="0.42" cy="0.36" r="0.75">
          <stop offset="0" stop-color="#fff" stop-opacity="0.22" />
          <stop offset="0.5" stop-color="#fff" stop-opacity="0" />
          <stop offset="1" stop-color="#000" stop-opacity="0.38" />
        </radialGradient>
      </defs>
      {fig(body.front, 0, 'Front')}
      {fig(body.back, 200, 'Back')}
    </svg>
  );
}

/**
 * Heat scale for weekly coverage: resting muscle when untouched, warming toward
 * full muscle red as it approaches the minimum, full red in range, orange when over.
 */
export function statusFill(score: number, range: [number, number] | undefined, status: RangeStatus): Fill | null {
  if (status === 'neutral' || score === 0) return null;
  if (status === 'over') return { color: 'var(--over)' };
  if (status === 'in') return { color: 'var(--muscle)' };
  const p = range && range[0] > 0 ? Math.min(1, score / range[0]) : 0;
  return { color: `color-mix(in srgb, var(--muscle) ${Math.round(25 + 50 * p)}%, var(--muscle-rest))` };
}

/** Highlight an exercise's muscles: primary full, secondary softer. */
export function highlightFill(muscles: Record<string, number>) {
  return (id: string): Fill | null => {
    const w = muscles[id] ?? 0;
    if (w >= 1) return { color: 'var(--muscle)' };
    if (w > 0) return { color: 'var(--muscle-soft)' };
    return null;
  };
}
