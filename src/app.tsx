import { useEffect, useState } from 'preact/hooks';
import { useStore, refreshToday } from './store';
import { SheetHost, ToastHost, closeAllSheets } from './ui/common';
import { RestTimerBar } from './ui/timer';
import { useKeepAwake } from './ui/wake';
import { hasStarted } from './logic/sets';
import { TodayView } from './ui/Today';
import { MapView } from './ui/MapView';
import { DietView } from './ui/Diet';
import { BodyView } from './ui/Body';
import { ProgressView } from './ui/Progress';
import { SettingsView } from './ui/Settings';
import { Icon, type IconName } from './ui/icons';

type Tab = 'today' | 'map' | 'diet' | 'body' | 'progress' | 'settings';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Today', icon: 'dumbbell' },
  { id: 'map', label: 'Muscles', icon: 'body' },
  { id: 'diet', label: 'Diet', icon: 'checklist' },
  { id: 'body', label: 'Weight', icon: 'scale' },
  { id: 'progress', label: 'Progress', icon: 'chart' },
  { id: 'settings', label: 'Settings', icon: 'sliders' }
];

export function App() {
  const st = useStore();
  const [tab, setTab] = useState<Tab>('today');
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') refreshToday(); };
    document.addEventListener('visibilitychange', onVis);
    const iv = window.setInterval(refreshToday, 60_000);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(iv); };
  }, []);
  const workout = st.sessions.get(st.today);
  useKeepAwake(st.settings.keepAwake && !!workout && !workout.completed && hasStarted(workout));
  if (!st.ready) return <div class="loading">Loading…</div>;
  const go = (t: Tab) => { closeAllSheets(); setTab(t); window.scrollTo(0, 0); };
  const tabs = TABS.filter(t => t.id !== 'diet' || st.settings.trackDiet);
  const at = tabs.some(t => t.id === tab) ? tab : 'today';
  return (
    <>
      <main>
        {at === 'today' && <TodayView goSettings={() => go('settings')} />}
        {at === 'map' && <MapView />}
        {at === 'diet' && <DietView goSettings={() => go('settings')} />}
        {at === 'body' && <BodyView />}
        {at === 'progress' && <ProgressView />}
        {at === 'settings' && <SettingsView />}
      </main>
      <RestTimerBar />
      <nav class="tabbar">
        {tabs.map(t => (
          <button key={t.id} class={at === t.id ? 'on' : ''} aria-current={at === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon name={t.icon} size={24} stroke={at === t.id ? 2 : 1.6} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <SheetHost />
      <ToastHost />
    </>
  );
}
