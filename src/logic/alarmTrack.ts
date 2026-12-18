/**
 * Builds the rest-alarm track as a WAV file: `silenceSeconds` of silence, then a few rounds of
 * beeps. 8 kHz, 8-bit mono keeps it small (8 KB a second). Pure, so it can be unit-tested.
 */
export const ALARM_RATE = 8000;
const MAX_SILENCE = 30 * 60; // seconds

/** Seconds of beeping after the silence: 3 rounds of 3 beeps. */
export const ALARM_SECONDS = 3 * (3 * 0.3 + 0.6);

export function alarmTrackWav(silenceSeconds: number): Uint8Array<ArrayBuffer> {
  const silence = Math.round(Math.min(Math.max(silenceSeconds, 0), MAX_SILENCE) * ALARM_RATE);
  const ring = Math.round(ALARM_SECONDS * ALARM_RATE);
  const n = silence + ring;
  const out = new Uint8Array(44 + n);
  const v = new DataView(out.buffer);
  const ascii = (o: number, t: string) => { for (let i = 0; i < t.length; i++) out[o + i] = t.charCodeAt(i); };
  ascii(0, 'RIFF'); v.setUint32(4, 36 + n, true); ascii(8, 'WAVE');
  ascii(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, ALARM_RATE, true); v.setUint32(28, ALARM_RATE, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  ascii(36, 'data'); v.setUint32(40, n, true);

  out.fill(128, 44); // 8-bit PCM is unsigned: 128 is silence
  const beepLen = 0.2, ramp = 0.01;
  for (let round = 0; round < 3; round++) for (let b = 0; b < 3; b++) {
    const start = silence + Math.round((round * 1.5 + b * 0.3) * ALARM_RATE);
    for (let i = 0; i < beepLen * ALARM_RATE; i++) {
      const t = i / ALARM_RATE;
      const env = Math.min(1, t / ramp, (beepLen - t) / ramp);
      const k = start + i;
      if (k < n) out[44 + k] = 128 + Math.round(110 * env * Math.sin(2 * Math.PI * 880 * t));
    }
  }
  return out;
}
