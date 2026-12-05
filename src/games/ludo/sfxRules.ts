// Ludo sounds, derived from state changes. Pure: no React, no audio.
import { BASE, COLORS, FINISH, LAST_LOOP_PROGRESS, type Color, type LudoState } from './engine.ts';
import type { SfxName } from '../../lib/sfx.ts';

// Progress 0..50 is the shared loop, 51..55 the coloured home lane, FINISH (56) the centre.
const HOME_LANE_START = LAST_LOOP_PROGRESS + 1;

type Tokens = Partial<Record<Color, number[]>>;

// Token sounds for one update. Priority: capture > reaching home > entering the home lane > move.
export function ludoTokenSfx(before: Tokens, after: Tokens): SfxName[] {
  let moved = false;
  let captured = false;
  let finished = false;
  let laneEntry = false;
  for (const color of COLORS) {
    const to = after[color] ?? [];
    const from = before[color] ?? [];
    to.forEach((progress, i) => {
      const was = from[i] ?? progress;
      if (was === progress) return;
      moved = true;
      if (was >= 0 && progress === BASE) captured = true;
      if (progress === FINISH && was !== FINISH) finished = true;
      else if (progress >= HOME_LANE_START && progress < FINISH && (was < HOME_LANE_START || was === BASE)) laneEntry = true;
    });
  }
  if (captured) return ['capture'];
  if (finished) return ['home'];
  if (laneEntry) return ['lane'];
  return moved ? ['hop'] : [];
}

function tokensOf(state: LudoState): Tokens {
  const out: Tokens = {};
  for (const player of state.players) out[player.color] = player.tokens;
  return out;
}

// Every Ludo state change, from the viewer's side. viewer is the viewer's colour, or null when spectating.
export function ludoStateSfx(prev: LudoState, next: LudoState, viewer: Color | null): SfxName[] {
  const sounds: SfxName[] = [];
  if (next.lastRoll !== null && next.lastRoll !== prev.lastRoll) sounds.push('dice');
  sounds.push(...ludoTokenSfx(tokensOf(prev), tokensOf(next)));
  const ranked = (state: LudoState, color: Color) => state.players.find((p) => p.color === color)?.rank ?? null;
  if (viewer && ranked(prev, viewer) === null && ranked(next, viewer) === 1) sounds.push('win');
  if (prev.status !== 'FINISHED' && next.status === 'FINISHED') sounds.push('gameover');
  return sounds;
}
