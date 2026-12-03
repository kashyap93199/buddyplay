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

// Public board state only. Hidden state (the memory deck and any pending
// Stone Paper Scissors pick) never reaches the client; the server keeps it.
// P1 is playerX and P2 is playerO for the new games.
export type Seat = 'P1' | 'P2';

export type MemoryBoard = {
  matched: boolean[];
  symbols: (number | null)[];
  revealed: number[];
  score: Record<Seat, number>;
};

export type DotsBoard = {
  lines: boolean[];
  owners: (Seat | null)[];
  score: Record<Seat, number>;
};

export type SpsChoice = 'stone' | 'paper' | 'scissors';

export type SpsRound = {
  P1: SpsChoice;
  P2: SpsChoice;
  winner: Seat | null;
};

export type SpsBoard = {
  score: Record<Seat, number>;
  pending: Record<Seat, boolean>;
  history: readonly SpsRound[];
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

export type MemoryMatch = MatchBase & { gameId: 'memory-match'; board: MemoryBoard };
export type DotsMatch = MatchBase & { gameId: 'dots-and-boxes'; board: DotsBoard };
export type SpsMatch = MatchBase & { gameId: 'stone-paper-scissors'; board: SpsBoard };

export type Match =
  | TicTacToeMatch
  | ConnectFourMatch
  | MemoryMatch
  | DotsMatch
  | SpsMatch;

// What a player sends for one move. Board games send a cell index (Connect
// Four: the column; Memory: card 0-15; Dots: line 0-39). Stone Paper Scissors
// sends a hidden pick.
export type MatchMove = { cellIndex: number } | { choice: SpsChoice };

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
