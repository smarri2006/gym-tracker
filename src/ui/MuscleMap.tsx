import { BACK, FRONT, silhouettePath, toPath } from './bodyShapes';

export type Fill = { color: string; opacity?: number };

/**
 * Front and back figures side by side. `fillFor(regionId)` decides the colour;
 * `onRegion` makes regions tappable.
 */
export function MuscleMap(props: {
  fillFor: (region: string) => Fill | null;
  onRegion?: (region: string) => void;
  selected?: string | null;
  small?: boolean;
  labels?: boolean;
}) {
  const sil = silhouettePath();
  const fig = (shapes: Record<string, [number, number][]>, dx: number, label: string) => (
    <g transform={`translate(${dx} 0)`}>
      <circle cx="100" cy="28" r="17" class="map-base" />
      <path d={sil} class="map-base" />
      {Object.entries(shapes).flatMap(([id, pts]) => {
        const f = props.fillFor(id);
        const common = {
          'data-region': id,
          class: `map-region ${props.onRegion ? 'tappable' : ''} ${props.selected === id ? 'selected' : ''}`,
          fill: f?.color ?? 'var(--map-empty)',
          'fill-opacity': f?.opacity ?? 1,
          onClick: props.onRegion ? () => props.onRegion!(id) : undefined
        };
        return [
          <path key={id + 'L'} d={toPath(pts)} {...common} />,
          <path key={id + 'R'} d={toPath(pts, true)} {...common} />
        ];
      })}
      {props.labels !== false && <text x="100" y="376" text-anchor="middle" class="map-label">{label}</text>}
    </g>
  );
  return (
    <svg class={`muscle-map ${props.small ? 'small' : ''}`} viewBox="0 0 400 384" role="img" aria-label="Muscle map, front and back">
      {fig(FRONT, 0, 'Front')}
      {fig(BACK, 200, 'Back')}
    </svg>
  );
}

export const STATUS_COLORS = {
  under: 'var(--under)', in: 'var(--in)', over: 'var(--over)', neutral: 'var(--neutral)'
} as const;

/** Highlight an exercise's muscles: primary full, secondary half. */
export function highlightFill(muscles: Record<string, number>) {
  return (id: string): Fill | null => {
    const w = muscles[id] ?? 0;
    if (w >= 1) return { color: 'var(--accent)' };
    if (w > 0) return { color: 'var(--accent)', opacity: 0.45 };
    return null;
  };
}
