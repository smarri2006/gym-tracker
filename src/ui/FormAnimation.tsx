import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MOTIONS, motionBox, renderMotion, type MotionId } from '../logic/formMotions';
import { Icon } from './icons';
import { useStore } from '../store';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Near limbs bright orange, far limbs darker. */
const bodyFill = (shade: number) => `color-mix(in srgb, var(--accent) ${Math.round(55 + 45 * shade)}%, #1a0c00)`;

/** The figure doing one motion on a loop. */
function MotionSvg(props: { motion: MotionId; playing: boolean }) {
  const { motion, playing } = props;
  const figure = useStore().settings.gender === 'female' ? 'female' : 'male';
  const box = useMemo(() => motionBox(motion, 14, figure), [motion, figure]);
  const [t, setT] = useState(0.3);
  const pos = useRef(0.3);

  useEffect(() => {
    if (!playing) return;
    const period = MOTIONS[motion].period * 1000;
    const t0 = performance.now() - pos.current * period;
    let raf = 0, last = 0;
    const loop = (now: number) => {
      if (now - last >= 33) { // ~30 fps is plenty and easier on the battery
        last = now;
        pos.current = ((now - t0) / period) % 1;
        setT(pos.current);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, motion]);

  const { prims } = renderMotion(motion, t, figure);
  return (
    <svg viewBox={box.join(' ')} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {prims.map((p, i) => (
        <path key={i} d={p.d} class={`fa-${p.tone}`}
          style={p.tone === 'body' ? { fill: bodyFill(p.shade) } : p.w ? { strokeWidth: p.w } : undefined} />
      ))}
    </svg>
  );
}

/** Looping form demo: an orange mannequin with the muscle map's proportions, male or female. Tap to pause. */
export function FormAnimation(props: { motion: MotionId; label: string }) {
  const { motion } = props;
  const [playing, setPlaying] = useState(() => !reducedMotion());

  return (
    <button class="form-anim link-reset" onClick={() => setPlaying(!playing)} aria-pressed={!playing}
      aria-label={`${props.label} form animation. ${playing ? 'Tap to pause' : 'Paused, tap to play'}`}>
      <MotionSvg motion={motion} playing={playing} />
      {!playing && <span class="fa-paused"><Icon name="chevronRight" size={18} stroke={2.4} />Paused</span>}
    </button>
  );
}

/** Rest day: the figure taking it easy. */
export function RestGraphic() {
  return (
    <div class="rest-graphic" role="img" aria-label="Rest day">
      <span class="moon" aria-hidden="true" />
      <span class="zs serif" aria-hidden="true"><i>z</i><i>z</i><i>z</i></span>
      <MotionSvg motion="lounge" playing={!reducedMotion()} />
    </div>
  );
}
