// Game sound effects, synthesised with the Web Audio API. No audio files: nothing extra to download.
// Every call is safe to make at any time. If audio is unavailable, or the browser has not been
// allowed to play yet, the call does nothing. A sound never breaks a game.

export type SfxName =
  | 'dice'
  | 'hop'
  | 'capture'
  | 'home'
  | 'win'
  | 'gameover'
  | 'lane'
  | 'lose'
  | 'draw'
  | 'place'
  | 'drop'
  | 'flip'
  | 'match'
  | 'line'
  | 'box'
  | 'reveal';

type TraceSink = { __bpSfxTrace?: SfxName[] };

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(ctx.destination);
    // One shared second of white noise for clicks, flicks and whooshes.
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

type ToneOpts = {
  type: OscillatorType;
  freq: number;
  slideTo?: number;
  at?: number;
  dur: number;
  gain?: number;
};

function tone(c: AudioContext, bus: GainNode, o: ToneOpts) {
  const start = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.freq, start);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, start + o.dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(o.gain ?? 0.25, start + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, start + o.dur);
  osc.connect(env).connect(bus);
  osc.start(start);
  osc.stop(start + o.dur + 0.03);
}

type NoiseOpts = {
  filter: BiquadFilterType;
  freq: number;
  slideTo?: number;
  at?: number;
  dur: number;
  gain?: number;
};

function burst(c: AudioContext, bus: GainNode, o: NoiseOpts) {
  if (!noise) return;
  const start = c.currentTime + (o.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = noise;
  const filter = c.createBiquadFilter();
  filter.type = o.filter;
  filter.frequency.setValueAtTime(o.freq, start);
  if (o.slideTo) filter.frequency.exponentialRampToValueAtTime(o.slideTo, start + o.dur);
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(o.gain ?? 0.3, start + 0.005);
  env.gain.exponentialRampToValueAtTime(0.0001, start + o.dur);
  src.connect(filter).connect(env).connect(bus);
  src.start(start, Math.random() * 0.4, o.dur + 0.03);
}

// Each sound is a few short layers. Times are seconds from now.
function synth(c: AudioContext, bus: GainNode, name: SfxName) {
  switch (name) {
    case 'dice':
      // Six quick rattles while the die tumbles (the Dice component ticks every 70 ms), then a thud.
      for (let i = 0; i < 6; i += 1) burst(c, bus, { filter: 'bandpass', freq: 2200 + i * 150, at: i * 0.07, dur: 0.03, gain: 0.32 });
      tone(c, bus, { type: 'sine', freq: 170, slideTo: 90, at: 0.42, dur: 0.14, gain: 0.3 });
      return;
    case 'hop':
      tone(c, bus, { type: 'triangle', freq: 520, slideTo: 820, dur: 0.1, gain: 0.22 });
      return;
    case 'capture':
      tone(c, bus, { type: 'sawtooth', freq: 880, slideTo: 150, dur: 0.36, gain: 0.14 });
      burst(c, bus, { filter: 'lowpass', freq: 1400, slideTo: 300, dur: 0.25, gain: 0.25 });
      return;
    case 'home':
      [523, 659, 784, 1047].forEach((f, i) => tone(c, bus, { type: 'triangle', freq: f, at: i * 0.09, dur: 0.26, gain: 0.24 }));
      return;
    case 'lane':
      // A token turning into its home lane: a bright two-note lift.
      tone(c, bus, { type: 'triangle', freq: 660, dur: 0.1, gain: 0.22 });
      tone(c, bus, { type: 'triangle', freq: 990, at: 0.09, dur: 0.14, gain: 0.2 });
      return;
    case 'gameover':
      // Full game-over: a slow descent that resolves on a held chord.
      [659, 587, 523, 392].forEach((f, i) => tone(c, bus, { type: 'sine', freq: f, at: i * 0.16, dur: 0.22, gain: 0.22 }));
      [262, 330, 392].forEach((f) => tone(c, bus, { type: 'triangle', freq: f, at: 0.66, dur: 1.1, gain: 0.14 }));
      return;
    case 'win':
      [523, 659, 784].forEach((f, i) => tone(c, bus, { type: 'triangle', freq: f, at: i * 0.12, dur: 0.2, gain: 0.22 }));
      [523, 659, 784, 1047].forEach((f) => tone(c, bus, { type: 'triangle', freq: f, at: 0.38, dur: 0.85, gain: 0.16 }));
      return;
    case 'lose':
      tone(c, bus, { type: 'sine', freq: 392, slideTo: 330, dur: 0.26, gain: 0.26 });
      tone(c, bus, { type: 'sine', freq: 330, slideTo: 262, at: 0.26, dur: 0.42, gain: 0.26 });
      return;
    case 'draw':
      tone(c, bus, { type: 'sine', freq: 440, dur: 0.24, gain: 0.22 });
      tone(c, bus, { type: 'sine', freq: 440, at: 0.3, dur: 0.3, gain: 0.2 });
      return;
    case 'place':
      tone(c, bus, { type: 'sine', freq: 700, slideTo: 420, dur: 0.09, gain: 0.26 });
      return;
    case 'drop':
      tone(c, bus, { type: 'sine', freq: 240, slideTo: 95, dur: 0.2, gain: 0.34 });
      burst(c, bus, { filter: 'lowpass', freq: 600, dur: 0.12, gain: 0.2 });
      return;
    case 'flip':
      burst(c, bus, { filter: 'bandpass', freq: 3200, dur: 0.07, gain: 0.3 });
      tone(c, bus, { type: 'sine', freq: 1800, slideTo: 1200, dur: 0.05, gain: 0.08 });
      return;
    case 'match':
      tone(c, bus, { type: 'sine', freq: 880, dur: 0.45, gain: 0.25 });
      tone(c, bus, { type: 'sine', freq: 1320, at: 0.08, dur: 0.4, gain: 0.18 });
      return;
    case 'line':
      tone(c, bus, { type: 'triangle', freq: 600, dur: 0.05, gain: 0.2 });
      return;
    case 'box':
      tone(c, bus, { type: 'sine', freq: 1000, dur: 0.25, gain: 0.24 });
      tone(c, bus, { type: 'sine', freq: 1500, at: 0.06, dur: 0.25, gain: 0.2 });
      return;
    case 'reveal':
      burst(c, bus, { filter: 'bandpass', freq: 900, slideTo: 2600, dur: 0.28, gain: 0.25 });
      return;
  }
}

// Mute state, saved in localStorage. Default is sound on.
const MUTE_KEY = 'bp-sfx-muted';
const listeners = new Set<() => void>();

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

let muted = typeof window !== 'undefined' ? readMuted() : false;

export function isSfxMuted(): boolean {
  return muted;
}

export function setSfxMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    // Storage can be blocked; the mute still applies for this page view.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeSfxMuted(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Plays one named sound. Safe to call at any time, including before the first user gesture.
export function playSfx(name: SfxName): void {
  // Tests can read the names actually played (after mute), without listening.
  if (muted) return;
  const trace = (globalThis as TraceSink).__bpSfxTrace;
  if (trace) trace.push(name);
  try {
    const c = context();
    if (!c || !out) return;
    synth(c, out, name);
  } catch {
    // Audio must never break a game.
  }
}
