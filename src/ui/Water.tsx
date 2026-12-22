import { useStore, waterDayOn } from '../store';
import { barGlasses, tapWater, toGlasses, toOz, waterGoal, type WaterDay } from '../logic/water';
import { fmtNum } from '../logic/validate';
import { Icon } from './icons';

const DAY_LABEL: Record<WaterDay, string> = { rest: 'rest day', training: 'training day', default: '' };

/** Glasses drunk on a date: a bar with one segment per glass and a marker at the day's goal. */
export function WaterCard(props: { date: string; ml: number; onChange: (ml: number) => void }) {
  const { water: w, targets } = useStore().settings;
  const kind = waterDayOn(props.date);
  const goal = waterGoal(w, kind, targets.waterGoalMl);
  const n = toGlasses(props.ml, w);
  const max = barGlasses(w, goal);
  const left = goal === null ? null : Math.round((goal - n) * 10) / 10;
  const unit = (x: number) => (x === 1 ? 'glass' : 'glasses');
  const goalText = goal === null ? '' : `Goal ${fmtNum(goal)}${kind !== 'default' ? `, ${DAY_LABEL[kind]}` : ''}`;
  return (
    <section class="section">
      <span class="label">Water</span>
      <div class="panel water">
        <div class="row between">
          <button class="icon-btn filled" disabled={props.ml <= 0} onClick={() => props.onChange(tapWater(props.ml, -1, w))} aria-label="Remove a glass"><span style={{ fontSize: '1.3rem' }}>−</span></button>
          <div class="center" role="status">
            <div class="serif num" style={{ fontSize: '1.8rem' }}><Icon name="water" size={20} class="accent" /> {fmtNum(n)} <span class="muted small">{unit(n)}</span></div>
            {left !== null && <div class="muted tiny">{left > 0 ? `${fmtNum(left)} to go` : 'Goal reached'}</div>}
          </div>
          <button class="icon-btn filled accent" onClick={() => props.onChange(tapWater(props.ml, 1, w))} aria-label="Add a glass"><Icon name="plus" size={20} /></button>
        </div>
        <div class="water-bar" role="img" aria-label={`${fmtNum(n)} ${unit(n)}${goal !== null ? `, goal ${fmtNum(goal)}` : ''}`}>
          {Array.from({ length: max }, (_, i) => (
            <span class="seg-glass" key={i}><span style={{ width: `${Math.min(1, Math.max(0, n - i)) * 100}%` }} /></span>
          ))}
          {goal !== null && <span class="water-goal" style={{ left: `${(goal / max) * 100}%` }} />}
        </div>
        <div class="row between muted tiny">
          <span>{goalText}</span>
          <span>{fmtNum(w.glassMl)} ml ({toOz(w.glassMl)} oz) a glass</span>
        </div>
      </div>
    </section>
  );
}
