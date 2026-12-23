import { useStore, waterDayOn } from '../store';
import { barGlasses, glassFill, goalGlass, toGlasses, toOz, waterGoal, type WaterDay } from '../logic/water';
import { fmtNum } from '../logic/validate';
import { haptic } from './common';
import { Icon } from './icons';

const DAY_LABEL: Record<WaterDay, string> = { rest: 'rest day', training: 'training day', default: '' };
const PER_ROW = 12;
/** Water level inside the glass, in the drawing's units. */
const FULL_Y = 7, EMPTY_Y = 31;

/** Glasses drunk on a date: a row of glasses that fill up, with the day's goal marked under one of them. */
export function WaterCard(props: { date: string; ml: number; onTap: (dir: 1 | -1) => void; goSettings: () => void }) {
  const { water: w, targets } = useStore().settings;
  const kind = waterDayOn(props.date);
  const goal = waterGoal(w, kind, targets.waterGoalMl);
  const n = toGlasses(props.ml, w);
  const max = barGlasses(w, goal);
  const mark = goalGlass(goal);
  const columns = Math.ceil(max / Math.ceil(max / PER_ROW)); // long bars wrap into even rows
  const left = goal === null ? null : Math.round((goal - n) * 10) / 10;
  const unit = (x: number) => (x === 1 ? 'glass' : 'glasses');
  const tapMl = fmtNum(w.step * w.glassMl, 0);
  const tap = (dir: 1 | -1) => { haptic(); props.onTap(dir); };
  const openSettings = () => {
    props.goSettings();
    setTimeout(() => document.getElementById('water-settings')?.scrollIntoView({ block: 'center' }), 50); // once Settings has rendered
  };
  return (
    <section class="section">
      <span class="label">Water</span>
      <div class="panel water">
        <div class="row between">
          <button class="icon-btn filled" disabled={props.ml <= 0} onClick={() => tap(-1)} aria-label={`Remove ${tapMl} ml`}><span style={{ fontSize: '1.3rem' }}>−</span></button>
          <div class="center" role="status">
            <div class="serif num" style={{ fontSize: '1.8rem' }}><Icon name="water" size={20} class="water-icon" /> {fmtNum(n)} <span class="muted small">of {max} glasses</span></div>
            <div class="muted tiny">{fmtNum(props.ml, 0)} ml{left !== null && (left > 0 ? ` · ${fmtNum(left)} to go` : ' · goal reached')}</div>
          </div>
          <button class="icon-btn filled accent" onClick={() => tap(1)} aria-label={`Add ${tapMl} ml`}><Icon name="plus" size={20} /></button>
        </div>
        <div class="glasses" role="img" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          aria-label={`${fmtNum(n)} of ${max} glasses${goal !== null ? `, goal ${fmtNum(goal)}` : ''}`}>
          <GlassDefs />
          {Array.from({ length: max }, (_, i) => <Glass key={i} fill={glassFill(n, i)} goal={mark === i} />)}
        </div>
        <div class="muted tiny center">
          {goal !== null && <div>Goal {fmtNum(goal)} {unit(goal)}{kind !== 'default' ? `, ${DAY_LABEL[kind]}` : ''}</div>}
          <div>Standard glass: {fmtNum(w.glassMl)} ml / {toOz(w.glassMl)} oz <span class="nowrap">(<button class="link tiny" onClick={openSettings}>change in Settings</button>)</span></div>
        </div>
      </div>
    </section>
  );
}

/** Shared by every glass on the card. */
function GlassDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="water-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#6fcbff" />
          <stop offset="1" stop-color="#1b7fdc" />
        </linearGradient>
        <clipPath id="glass-inside"><path d="M3 2 L5 28.2 Q5.2 30 7 30 H17 Q18.8 30 19 28.2 L21 2 Z" /></clipPath>
      </defs>
    </svg>
  );
}

function Glass(props: { fill: number; goal: boolean }) {
  return (
    <span class={`glass ${props.goal ? 'goal' : ''}`}>
      <svg viewBox="0 0 24 32" aria-hidden="true">
        <path class="glass-back" d="M3 2 L5 28.2 Q5.2 30 7 30 H17 Q18.8 30 19 28.2 L21 2 Z" />
        <g clip-path="url(#glass-inside)">
          <g class="glass-water" style={{ transform: `translateY(${EMPTY_Y - (EMPTY_Y - FULL_Y) * props.fill}px)` }}>
            <path d="M0 0.8 Q4 -0.8 8 0.8 T16 0.8 T24 0.8 V32 H0 Z" fill="url(#water-fill)" />
            <path d="M0 0.8 Q4 -0.8 8 0.8 T16 0.8 T24 0.8" fill="none" stroke="#d6f1ff" stroke-width="1" />
          </g>
        </g>
        <path class="glass-rim" d="M3 2 L5 28.2 Q5.2 30 7 30 H17 Q18.8 30 19 28.2 L21 2" />
        <path class="glass-shine" d="M6.6 9 L7.8 24" />
      </svg>
    </span>
  );
}
