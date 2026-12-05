// Display rule for token movement. Pure: no React, no timers.
//
// The engine state changes at once. The screen shows each token one square at a time, so the
// player can follow the move. `shown` is what is drawn now, `target` is the engine's value.

// Same value as BASE in engine.ts. Kept local so this file has no runtime import (Node tests load it directly).
const BASE_PROGRESS = -1;

// The next progress to draw, one square closer to target.
// A capture (target = base) returns the token to the yard at once.
export function nextShownProgress(shown: number, target: number): number {
  if (shown === target) return shown;
  if (target === BASE_PROGRESS) return BASE_PROGRESS;
  if (shown === BASE_PROGRESS) return 0;
  return shown < target ? shown + 1 : shown - 1;
}
