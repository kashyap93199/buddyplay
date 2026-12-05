// Display rule for token movement. Pure: no React, no timers.
//
// The engine state changes at once. The screen shows each token one square at a time, so the
// player can follow the move. `shown` is what is drawn now, `target` is the engine's value.

import type { Color } from './engine.ts';

// Same value as BASE in engine.ts. Kept local so this file has no runtime import (Node tests load it directly).
const BASE_PROGRESS = -1;

export type TokenRows = Partial<Record<Color, number[]>>;
export type TokenTarget = { color: Color; tokens: readonly number[] };

// The next progress to draw, one square closer to target.
// A forward move steps up. A capture (target = base) steps back down the same path to the yard,
// one square at a time, so the captured token visibly walks home.
export function nextShownProgress(shown: number, target: number): number {
  if (shown === target) return shown;
  if (target === BASE_PROGRESS) return shown <= BASE_PROGRESS + 1 ? BASE_PROGRESS : shown - 1;
  if (shown === BASE_PROGRESS) return 0;
  return shown < target ? shown + 1 : shown - 1;
}

// The rows drawn when nothing is animating: exactly the engine's tokens.
export function targetRows(targets: readonly TokenTarget[]): TokenRows {
  const out: TokenRows = {};
  for (const target of targets) out[target.color] = [...target.tokens];
  return out;
}

// Every token drawn at its engine position?
export function isSettledRows(rows: TokenRows, targets: readonly TokenTarget[]): boolean {
  return targets.every((target) =>
    target.tokens.every((to, i) => (rows[target.color]?.[i] ?? to) === to),
  );
}

// One animation tick: every token moves one square toward its engine position.
export function stepRows(rows: TokenRows, targets: readonly TokenTarget[]): TokenRows {
  const out: TokenRows = {};
  for (const target of targets) {
    out[target.color] = target.tokens.map((to, i) => nextShownProgress(rows[target.color]?.[i] ?? to, to));
  }
  return out;
}
