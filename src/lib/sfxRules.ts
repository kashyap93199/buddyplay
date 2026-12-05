// Which sound a board change calls for. Pure: no React, no audio. Each rule compares the previous
// and next state by counts, so a new game (counts go down) never plays a move sound.
import type { SfxName } from './sfx.ts';

type Score = Record<string, number>;
type Stateish = { status: string; winner?: string | null };

export type SingleGameId = 'tic-tac-toe' | 'connect-four' | 'memory-match' | 'dots-and-boxes' | 'stone-paper-scissors';

function countTrue(values: unknown): number {
  if (!Array.isArray(values)) return 0;
  return values.filter((value) => value === true).length;
}

function countFilled(cells: unknown): number {
  if (!Array.isArray(cells)) return 0;
  return cells.filter((cell) => cell !== null && cell !== undefined).length;
}

function sumScore(score: Score | undefined): number {
  if (!score) return 0;
  return Object.values(score).reduce((total, value) => total + (typeof value === 'number' ? value : 0), 0);
}

// A pick is waiting when the value is set: a choice string in single-player, true in multiplayer.
function pendingCount(pending: Record<string, unknown> | undefined): number {
  if (!pending) return 0;
  return Object.values(pending).filter((value) => value !== null && value !== undefined && value !== false).length;
}

// Board change sounds. Works on a single-player state or a multiplayer board, for the same game.
export function boardSfx(gameId: string, prev: unknown, next: unknown): SfxName[] {
  const a = prev as Record<string, unknown> | null;
  const b = next as Record<string, unknown> | null;
  if (!a || !b) return [];
  switch (gameId) {
    case 'tic-tac-toe':
    case 'connect-four': {
      const cells = (state: Record<string, unknown>) => (Array.isArray(state) ? state : (state.board as unknown));
      const grew = countFilled(cells(b)) > countFilled(cells(a));
      if (!grew) return [];
      return [gameId === 'tic-tac-toe' ? 'place' : 'drop'];
    }
    case 'memory-match': {
      if (sumScore(b.score as Score) > sumScore(a.score as Score)) return ['match'];
      const shown = (s: Record<string, unknown>) => (Array.isArray(s.revealed) ? s.revealed.length : 0);
      return shown(b) > shown(a) ? ['flip'] : [];
    }
    case 'dots-and-boxes': {
      if (sumScore(b.score as Score) > sumScore(a.score as Score)) return ['box'];
      return countTrue(b.lines) > countTrue(a.lines) ? ['line'] : [];
    }
    case 'stone-paper-scissors': {
      const rounds = (s: Record<string, unknown>) => (Array.isArray(s.history) ? s.history.length : 0);
      if (rounds(b) > rounds(a)) return ['reveal'];
      return pendingCount(b.pending as Record<string, unknown>) > pendingCount(a.pending as Record<string, unknown>)
        ? ['place']
        : [];
    }
    default:
      return [];
  }
}

// Outcome sounds for a finished game, seen from one viewer.
export function outcomeSfx(winner: string | null, viewer: string, drawn: boolean): SfxName[] {
  if (drawn) return ['draw'];
  return [winner === viewer ? 'win' : 'lose'];
}

// Single-player: one seat is the player, the other is the computer.
export function singleSfx(gameId: SingleGameId, prev: Stateish & Record<string, unknown>, next: Stateish & Record<string, unknown>, viewer: string): SfxName[] {
  if (prev.status !== 'IN_PROGRESS') return [];
  if (next.status === 'IN_PROGRESS') return boardSfx(gameId, prev, next);
  if (next.status === 'DRAW') return outcomeSfx(null, viewer, true);
  if (next.status === 'WON') return outcomeSfx(next.winner ?? null, viewer, false);
  return [];
}

// Multiplayer: a board update, or the end of the match, seen from the viewer.
export function matchSfx(
  gameId: string,
  prev: { id: string; status: string; stateVersion: number; winnerId: string | null; board: unknown } | null,
  next: { id: string; status: string; stateVersion: number; winnerId: string | null; board: unknown } | null,
  viewerId: string,
): SfxName[] {
  if (!prev || !next || prev.id !== next.id) return [];
  if (prev.status === 'ACTIVE' && next.status === 'COMPLETED') {
    return outcomeSfx(next.winnerId, viewerId, next.winnerId === null);
  }
  if (next.stateVersion > prev.stateVersion && next.status === 'ACTIVE') {
    return boardSfx(gameId, prev.board, next.board);
  }
  return [];
}
