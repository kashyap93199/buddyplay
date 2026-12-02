import type { Board } from '../../games/tic-tac-toe/engine';

export type MatchStatus = 'ACTIVE' | 'COMPLETED' | 'ABANDONED';

export type Match = {
  id: string;
  roomId: string;
  gameId: 'tic-tac-toe';
  playerXId: string;
  playerOId: string;
  status: MatchStatus;
  board: Board;
  currentTurn: string | null;
  stateVersion: number;
  winnerId: string | null;
  startedAt: string;
  endedAt: string | null;
};

export type MatchResultValue = 'WIN' | 'LOSS' | 'DRAW';

export type MatchResult = {
  matchId: string;
  playerId: string;
  result: MatchResultValue;
  score: number;
  createdAt: string;
};

export class MatchOperationError extends Error {
  readonly code: string;
  readonly status: number;
  readonly match: Match | null;

  constructor(
    code: string,
    message: string,
    status: number,
    match: Match | null = null,
  ) {
    super(message);
    this.name = 'MatchOperationError';
    this.code = code;
    this.status = status;
    this.match = match;
  }
}
