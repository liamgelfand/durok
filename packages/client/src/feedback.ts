import type { Cue } from './motion/cues.js';

/** Vibration pattern per cue, in milliseconds. */
const PATTERNS: Record<Cue | 'illegal', number | number[]> = {
  deal: 8,
  play: 12,
  take: [10, 30, 10],
  win: [20, 40, 20, 40, 40],
  lose: [60, 40, 60],
  illegal: [20, 30, 20],
};

/** Short synthesised tones (frequency in Hz, start offset and length in seconds) per cue. */
const TONES: Record<Cue | 'illegal', readonly (readonly [number, number, number])[]> = {
  deal: [[520, 0, 0.04], [440, 0.06, 0.04], [520, 0.12, 0.04]],
  play: [[300, 0, 0.06]],
  take: [[260, 0, 0.07], [200, 0.07, 0.09]],
  win: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.22]],
  lose: [[330, 0, 0.16], [262, 0.16, 0.16], [196, 0.32, 0.3]],
  illegal: [[150, 0, 0.09]],
};

let context: AudioContext | null = null;

function tones(cue: Cue | 'illegal'): void {
  const Ctor = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  const ctx = context;
  for (const [freq, start, length] of TONES[cue]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime + start;
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }
}

/** Plays the sound and vibration for a cue unless `muted`. Missing audio or vibration support is ignored. */
export function signal(cue: Cue | 'illegal', muted: boolean): void {
  if (muted) return;
  try {
    tones(cue);
  } catch {
    // Audio can be blocked until a user gesture; the game works without it.
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(PATTERNS[cue]);
  } catch {
    // Vibration is optional.
  }
}
