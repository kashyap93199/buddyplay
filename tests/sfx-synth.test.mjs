// Every sound runs its synth code without throwing (playSfx swallows errors, so this counts the audio nodes).
// Run with: node --experimental-strip-types --test tests/sfx-synth.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const NAMES = ['dice', 'hop', 'capture', 'home', 'lane', 'win', 'gameover', 'lose', 'draw', 'place', 'drop', 'flip', 'match', 'line', 'box', 'reveal'];

const calls = { osc: 0, buf: 0, gain: 0, filter: 0, src: 0 };
const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
const node = (kind) => ({ connect(n) { return n; }, ...(kind === 'gain' ? { gain: param() } : {}), ...(kind === 'filter' ? { frequency: param(), type: '' } : {}) });

class FakeAudioContext {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = node('dest'); }
  createGain() { calls.gain += 1; return node('gain'); }
  createOscillator() { calls.osc += 1; return { ...node('osc'), frequency: param(), start() {}, stop() {}, type: 'sine' }; }
  createBiquadFilter() { calls.filter += 1; return node('filter'); }
  createBuffer(_c, length) { calls.buf += 1; return { getChannelData: () => new Float32Array(length) }; }
  createBufferSource() { calls.src += 1; return { ...node('src'), start() {}, buffer: null }; }
  resume() { return Promise.resolve(); }
}

const store = new Map();
globalThis.window = { AudioContext: FakeAudioContext, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } };

const { playSfx, setSfxMuted } = await import('../src/lib/sfx.ts');

test('each sound builds audio nodes', () => {
  for (const name of NAMES) {
    const before = calls.osc + calls.src;
    playSfx(name);
    assert.ok(calls.osc + calls.src > before, `${name} built no audio nodes`);
  }
});

test('muted sounds build no audio and are not traced', () => {
  setSfxMuted(true);
  const trace = [];
  globalThis.__bpSfxTrace = trace;
  const before = calls.osc + calls.src;
  playSfx('win');
  assert.equal(calls.osc + calls.src, before);
  assert.deepEqual(trace, []);
  setSfxMuted(false);
  playSfx('hop');
  assert.deepEqual(trace, ['hop']);
  delete globalThis.__bpSfxTrace;
});

test('mute choice is saved', () => {
  setSfxMuted(true);
  assert.equal(store.get('bp-sfx-muted'), '1');
  setSfxMuted(false);
  assert.equal(store.get('bp-sfx-muted'), '0');
});
