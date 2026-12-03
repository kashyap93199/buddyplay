import type { Board as TicTacToeBoard } from '../../games/tic-tac-toe/engine';
import type { Board as ConnectFourBoard } from '../../games/connect-four/engine';

export type MatchStatus = 'ACTIVE' | 'COMPLETED' | 'ABANDONED';

type MatchBase = {
  id: string;
  roomId: string;
  playerXId: string;
  playerOId: string;
  status: MatchStatus;
  currentTurn: string | null;
  stateVersion: number;
  winnerId: string | null;
  startedAt: string;
  endedAt: string | null;
};

// Discriminated on gameId so each board keeps its own cell type.
// Tic-tac-toe: X and O. Connect Four: R (red, player X) and Y (yellow, player O).
export type TicTacToeMatch = MatchBase & {
  gameId: 'tic-tac-toe';
  board: TicTacToeBoard;
};

export type ConnectFourMatch = MatchBase & {
  gameId: 'connect-four';
  board: ConnectFourBoard;
};

export type Match = TicTacToeMatch | ConnectFourMatch;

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
