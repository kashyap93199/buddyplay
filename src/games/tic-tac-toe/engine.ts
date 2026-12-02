export type Mark = 'X' | 'O';
export type Cell = Mark | null;
export type Board = readonly [
  Cell,
  Cell,
  Cell,
  Cell,
  Cell,
  Cell,
  Cell,
  Cell,
  Cell,
];

export type GameStatus = 'IN_PROGRESS' | 'WON' | 'DRAW';
export type MoveRejection =
  | 'OUT_OF_BOUNDS'
  | 'CELL_OCCUPIED'
  | 'GAME_OVER'
  | 'WRONG_TURN';

export type GameState = {
  board: Board;
  currentTurn: Mark;
  status: GameStatus;
  winner: Mark | null;
  winningLine: readonly number[] | null;
  moveCount: number;
};

export type MoveResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: MoveRejection };

export const EMPTY_BOARD: Board = [
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
];

export const WINNING_LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function otherMark(mark: Mark): Mark {
  return mark === 'X' ? 'O' : 'X';
}

function boardWithMark(board: Board, index: number, mark: Mark): Board {
  const next: [Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell] = [
    ...board,
  ];
  next[index] = mark;
  return next;
}

export function createInitialGame(): GameState {
  return {
    board: EMPTY_BOARD,
    currentTurn: 'X',
    status: 'IN_PROGRESS',
    winner: null,
    winningLine: null,
    moveCount: 0,
  };
}

export function getAvailableMoves(board: Board): number[] {
  return board.flatMap((cell, index) => (cell === null ? [index] : []));
}

export function evaluateBoard(board: Board):
  | { winner: Mark; winningLine: readonly number[] }
  | { winner: null; winningLine: null } {
  for (const line of WINNING_LINES) {
    const [a, b, c] = line;
    const mark = board[a];
    if (mark && board[b] === mark && board[c] === mark) {
      return { winner: mark, winningLine: line };
    }
  }

  return { winner: null, winningLine: null };
}

export function makeMove(
  state: GameState,
  index: number,
  mark: Mark = state.currentTurn,
): MoveResult {
  if (!Number.isInteger(index) || index < 0 || index >= state.board.length) {
    return { ok: false, reason: 'OUT_OF_BOUNDS' };
  }

  if (state.status !== 'IN_PROGRESS') {
    return { ok: false, reason: 'GAME_OVER' };
  }

  if (mark !== state.currentTurn) {
    return { ok: false, reason: 'WRONG_TURN' };
  }

  if (state.board[index] !== null) {
    return { ok: false, reason: 'CELL_OCCUPIED' };
  }

  const board = boardWithMark(state.board, index, mark);

  const outcome = evaluateBoard(board);
  const moveCount = state.moveCount + 1;

  if (outcome.winner) {
    return {
      ok: true,
      state: {
        board,
        currentTurn: otherMark(mark),
        status: 'WON',
        winner: outcome.winner,
        winningLine: outcome.winningLine,
        moveCount,
      },
    };
  }

  if (moveCount === 9) {
    return {
      ok: true,
      state: {
        board,
        currentTurn: otherMark(mark),
        status: 'DRAW',
        winner: null,
        winningLine: null,
        moveCount,
      },
    };
  }

  return {
    ok: true,
    state: {
      board,
      currentTurn: otherMark(mark),
      status: 'IN_PROGRESS',
      winner: null,
      winningLine: null,
      moveCount,
    },
  };
}

function findWinningMove(board: Board, mark: Mark): number | null {
  for (const index of getAvailableMoves(board)) {
    const candidate = boardWithMark(board, index, mark);
    if (evaluateBoard(candidate).winner === mark) return index;
  }

  return null;
}

export function chooseBotMove(
  board: Board,
  botMark: Mark = 'O',
): number | null {
  const available = getAvailableMoves(board);
  if (available.length === 0) return null;

  const winningMove = findWinningMove(board, botMark);
  if (winningMove !== null) return winningMove;

  const blockingMove = findWinningMove(board, otherMark(botMark));
  if (blockingMove !== null) return blockingMove;

  const preferredOrder = [4, 0, 2, 6, 8, 1, 3, 5, 7];
  return preferredOrder.find((index) => board[index] === null) ?? null;
}
