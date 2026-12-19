import { useEffect, useState } from 'preact/hooks';
import { state } from '../store';
import { alarmTrackWav } from '../logic/alarmTrack';
import { Icon } from './icons';

let endsAt: number | null = null;
let duration = 120;
let fired = false;
let audio: AudioContext | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

/** Call from a tap handler so iOS lets us play sound later. */
function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio ??= new AC();
    if (audio.state === 'suspended') void audio.resume();
  } catch { audio = null; }
}

// ---------- background alarm ----------
// Browsers pause timers and Web Audio once the app is hidden or the phone is locked, but a media
// element that is already playing keeps going. So when a rest starts (from a tap, which lets us
// play sound), we play one track that is silent for the rest time and then rings. iOS treats it
// like music: it plays with the screen locked and on silent mode, and it pauses other audio.
let track: HTMLAudioElement | null = null;
let trackUrl: string | null = null;
let trackPlaying = false;

function playTrack(seconds: number) {
  stopTrack();
  if (!state.settings.backgroundAlarm || seconds <= 0) return;
  try {
    track ??= new Audio();
    trackUrl = URL.createObjectURL(new Blob([alarmTrackWav(seconds)], { type: 'audio/wav' }));
    track.src = trackUrl;
    track.onended = () => { trackPlaying = false; fired = true; };
    trackPlaying = true;
    track.play().catch(() => { trackPlaying = false; });
    const ms = navigator.mediaSession;
    if (ms) {
      ms.metadata = new MediaMetadata({ title: 'Rest timer', artist: 'Workout Tracker' });
      ms.setActionHandler('pause', () => stopRest());
      ms.setActionHandler('stop', () => stopRest());
    }
  } catch { trackPlaying = false; }
}

function stopTrack() {
  if (track) { track.onended = null; track.pause(); track.removeAttribute('src'); track.load(); }
  if (trackUrl) URL.revokeObjectURL(trackUrl);
  trackUrl = null; trackPlaying = false;
}

function beep() {
  if (trackPlaying) return; // the track rings on its own
  if (!audio) return;
  const t0 = audio.currentTime;
  for (let i = 0; i < 3; i++) {
    const o = audio.createOscillator(); const g = audio.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.0001, t0 + i * 0.3);
    g.gain.exponentialRampToValueAtTime(0.4, t0 + i * 0.3 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.3 + 0.2);
    o.start(t0 + i * 0.3); o.stop(t0 + i * 0.3 + 0.22);
  }
  navigator.vibrate?.([200, 100, 200]);
}

export function startRest(seconds: number) {
  unlockAudio();
  duration = seconds; endsAt = Date.now() + seconds * 1000; fired = false;
  playTrack(seconds);
  emit();
}
export function stopRest() { endsAt = null; stopTrack(); emit(); }
function adjust(delta: number) {
  if (!endsAt) return;
  endsAt = Math.max(Date.now() + 1000, endsAt + delta * 1000); fired = false;
  playTrack((endsAt - Date.now()) / 1000);
  emit();
}

export function RestTimerBar() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick(x => x + 1); listeners.add(l);
    const iv = window.setInterval(() => {
      if (endsAt && !fired && Date.now() >= endsAt) { fired = true; beep(); }
      if (endsAt) tick(x => x + 1);
    }, 250);
    return () => { listeners.delete(l); clearInterval(iv); };
  }, []);
  if (!endsAt) return null;
  const left = Math.ceil((endsAt - Date.now()) / 1000);
  const done = left <= 0;
  const abs = Math.abs(left);
  const mmss = `${done ? '+' : ''}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
  const pct = done ? 100 : 100 - (left / duration) * 100;
  return (
    <div class={`rest-bar ${done ? 'done' : ''}`} role="timer" aria-live="polite">
      <div class="rest-progress" style={{ width: `${pct}%` }} />
      <button class="icon-btn" onClick={() => adjust(-30)} aria-label="Subtract 30 seconds">−30</button>
      <div class="rest-time"><small>{done ? 'Go' : 'Rest'}</small>{mmss}</div>
      <button class="icon-btn" onClick={() => adjust(30)} aria-label="Add 30 seconds">+30</button>
      <button class="icon-btn filled" onClick={stopRest} aria-label="Stop timer"><Icon name="x" size={18} /></button>
    </div>
  );
}
