import { useEffect, useState } from 'react';
import { isSettledRows, stepRows, targetRows, type TokenRows, type TokenTarget } from './animation';

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Tokens glide one square per tick toward the engine's positions. A new matchKey snaps straight to
// the engine (a new game, or the first load), so nothing animates from the start of a game.
// Returns what is drawn now and whether every token has reached its engine square.
export function useSteppedTokens(
  targets: readonly TokenTarget[],
  matchKey: string,
  stepMs: number,
): { rows: TokenRows; settled: boolean } {
  const [state, setState] = useState<{ key: string | null; rows: TokenRows }>({ key: null, rows: {} });

  // A different match draws its engine positions at once, without a walk.
  const drawn = state.key === matchKey ? state.rows : targetRows(targets);
  const settled = isSettledRows(drawn, targets);

  useEffect(() => {
    if (state.key !== matchKey) {
      setState({ key: matchKey, rows: targetRows(targets) });
      return;
    }
    if (isSettledRows(state.rows, targets)) return;
    if (reducedMotion()) {
      setState({ key: matchKey, rows: targetRows(targets) });
      return;
    }
    const timer = window.setTimeout(() => {
      setState((current) => ({ key: matchKey, rows: stepRows(current.key === matchKey ? current.rows : {}, targets) }));
    }, stepMs);
    return () => window.clearTimeout(timer);
  }, [state, targets, matchKey, stepMs]);

  return { rows: drawn, settled };
}
