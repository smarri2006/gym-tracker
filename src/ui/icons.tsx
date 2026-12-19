import type { JSX, ComponentChildren } from 'preact';

const P: Record<string, JSX.Element> = {
  dumbbell: <><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></>,
  body: <><circle cx="12" cy="4.5" r="2" /><path d="M12 7v7M12 14l-3 7M12 14l3 7M6 9.5l6-1 6 1" /></>,
  checklist: <><path d="M10 6h10M10 12h10M10 18h10" /><path d="M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5" /></>,
  scale: <><rect x="3.5" y="4" width="17" height="16" rx="4" /><path d="M8.5 10a4.5 4.5 0 0 1 7 0M12 10.5l1.2-2" /></>,
  chart: <><path d="M4 19h16" /><path d="M5 15l4.5-4.5 3.5 3.5L19.5 7" /><path d="M15.5 7h4v4" /></>,
  more: <><circle cx="12" cy="12" r="9" /><circle cx="8" cy="12" r="0.6" fill="currentColor" /><circle cx="12" cy="12" r="0.6" fill="currentColor" /><circle cx="16" cy="12" r="0.6" fill="currentColor" /></>,
  sliders: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  chevronLeft: <path d="M15 5l-7 7 7 7" />,
  chevronRight: <path d="M9 5l7 7-7 7" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
  swap: <><path d="M7 4L4 7l3 3M4 7h12a4 4 0 0 1 4 4" /><path d="M17 20l3-3-3-3M20 17H8a4 4 0 0 1-4-4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z" />,
  grip: <><circle cx="9" cy="7" r="0.9" fill="currentColor" /><circle cx="15" cy="7" r="0.9" fill="currentColor" /><circle cx="9" cy="12" r="0.9" fill="currentColor" /><circle cx="15" cy="12" r="0.9" fill="currentColor" /><circle cx="9" cy="17" r="0.9" fill="currentColor" /><circle cx="15" cy="17" r="0.9" fill="currentColor" /></>,
  dots: <><circle cx="5.5" cy="12" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="18.5" cy="12" r="1.2" fill="currentColor" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.1" /></>,
  wind: <><path d="M3 8h11a3 3 0 1 0-3-3" /><path d="M3 12h16a3 3 0 1 1-3 3" /><path d="M3 16h7" /></>,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  download: <><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></>,
  upload: <><path d="M12 15V4M7 9l5-5 5 5" /><path d="M5 20h14" /></>,
  file: <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" /><path d="M14 3.5V8h4" /></>,
  clock: <><circle cx="12" cy="12.5" r="8" /><path d="M12 8v4.5l3 2" /></>,
  edit: <><path d="M4.5 19.5l1-4L16 5a2.1 2.1 0 0 1 3 3L8.5 18.5z" /><path d="M14 7l3 3" /></>,
  trophy: <><path d="M8 4h8v6a4 4 0 0 1-8 0z" /><path d="M8 6H4.5c0 3 1.3 4.5 3.7 4.7M16 6h3.5c0 3-1.3 4.5-3.7 4.7M12 14v4M8.5 20h7M10 18h4" /></>,
  trash: <><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" /></>,
  sparkle: <path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  water: <path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" />
};

export type IconName = keyof typeof P;

export function Icon(props: { name: IconName; size?: number; class?: string; stroke?: number; fill?: boolean }) {
  const s = props.size ?? 22;
  return (
    <svg
      class={`icon ${props.class ?? ''}`} width={s} height={s} viewBox="0 0 24 24" aria-hidden="true"
      fill={props.fill ? 'currentColor' : 'none'} stroke="currentColor" stroke-width={props.stroke ?? 1.7}
      stroke-linecap="round" stroke-linejoin="round"
    >
      {P[props.name]}
    </svg>
  );
}

/** Circular progress ring. */
export function Ring(props: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ComponentChildren }) {
  const size = props.size ?? 34, sw = props.stroke ?? 3;
  const r = (size - sw) / 2, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, props.value));
  return (
    <svg class="progress-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={props.track ?? 'var(--s3)'} stroke-width={sw} />
      {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={props.color ?? 'var(--accent)'} stroke-width={sw} stroke-linecap="round"
        stroke-dasharray={`${c * v} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray 0.3s' }} />}
      {props.children}
    </svg>
  );
}
