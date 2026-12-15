import { useEffect } from 'preact/hooks';

/** Let the screen sleep again after this long without a touch, e.g. if a workout was never finished. */
const IDLE_MS = 30 * 60_000;

export const canKeepAwake = () => 'wakeLock' in navigator;

/** Hold a screen wake lock while `active`. Browsers drop it when the app is hidden, so it is taken again on return. */
export function useKeepAwake(active: boolean) {
  useEffect(() => {
    if (!active || !canKeepAwake()) return;
    let lock: WakeLockSentinel | null = null;
    let pending = false, stopped = false, lastTouch = Date.now();

    const sync = async () => {
      const want = !stopped && document.visibilityState === 'visible' && Date.now() - lastTouch < IDLE_MS;
      if (!want) { const l = lock; lock = null; await l?.release().catch(() => {}); return; }
      if (pending || (lock && !lock.released)) return;
      pending = true;
      try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; /* e.g. low power mode */ }
      pending = false;
      if (stopped) void sync();
    };
    const onTouch = () => { lastTouch = Date.now(); void sync(); };

    void sync();
    const iv = window.setInterval(sync, 60_000);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('pointerdown', onTouch);
    return () => {
      stopped = true; clearInterval(iv);
      document.removeEventListener('visibilitychange', sync);
      document.removeEventListener('pointerdown', onTouch);
      void sync();
    };
  }, [active]);
}
