// Connect Four rules. Pure functions, no React or Supabase imports, so the same
// logic can be unit-tested under plain Node. The server re-runs these rules
// before it accepts a move.

export const COLUMNS = 7;
export const ROWS = 6;
export const CELL_COUNT = COLUMNS * ROWS;

// Red moves first. Red is the X seat, Yellow is the O seat in the room.
export type Disc = 'R' | 'Y';
export type Cell = Disc | null;
// 42 cells, row-major, row 0 is the top row.
export type Board = readonly Cell[];

export type GameStatus = 'IN_PROGRESS' | 'WON' | 'DRAW';

export type MoveRejection = 'OUT_OF_BOUNDS' | 'COLUMN_FULL' | 'GAME_OVER' | 'WRONG_TURN';

export type GameState = {
  board: Board;
  currentTurn: Disc;
  status: GameStatus;
  winner: Disc | null;
  winningLine: readonly number[] | null;
  moveCount: number;
};

export type MoveResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: MoveRejection };

export function createInitialGame(): GameState {
  return {
    board: Array.from({ length: CELL_COUNT }, () => null),
    currentTurn: 'R',
    status: 'IN_PROGRESS',
    winner: null,
    winningLine: null,
    moveCount: 0,
  };
}

export function otherDisc(disc: Disc): Disc {
  return disc === 'R' ? 'Y' : 'R';
}

export function cellIndex(row: number, column: number): number {
  return row * COLUMNS + column;
}

// Row a disc would land on in this column (the lowest empty cell), or null if full.
export function landingRow(board: Board, column: number): number | null {
  for (let row = ROWS - 1; row >= 0; row -= 1) {
    if (board[cellIndex(row, column)] === null) return row;
  }
  return null;
}

export function availableColumns(board: Board): number[] {
  const columns: number[] = [];
  for (let column = 0; column < COLUMNS; column += 1) {
    if (landingRow(board, column) !== null) columns.push(column);
  }
  return columns;
}

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal down-right
  [1, -1], // diagonal down-left
];

// Returns the four winning cell indexes, or null if nobody has four in a row.
export function findWinningLine(board: Board): readonly number[] | null {
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const color = board[cellIndex(row, column)];
      if (color === null) continue;
      for (const [dRow, dColumn] of DIRECTIONS) {
        const line: number[] = [];
        for (let step = 0; step < 4; step += 1) {
          const r = row + dRow * step;
          const c = column + dColumn * step;
          if (r < 0 || r >= ROWS || c < 0 || c >= COLUMNS) break;
          if (board[cellIndex(r, c)] !== color) break;
          line.push(cellIndex(r, c));
        }
        if (line.length === 4) return line;
      }
    }
  }
  return null;
}

export function makeMove(state: GameState, column: number, disc: Disc): MoveResult {
  if (state.status !== 'IN_PROGRESS') return { ok: false, reason: 'GAME_OVER' };
  if (!Number.isInteger(column) || column < 0 || column >= COLUMNS) {
    return { ok: false, reason: 'OUT_OF_BOUNDS' };
  }
  if (disc !== state.currentTurn) return { ok: false, reason: 'WRONG_TURN' };

  const row = landingRow(state.board, column);
  if (row === null) return { ok: false, reason: 'COLUMN_FULL' };

  const next = state.board.slice();
  next[cellIndex(row, column)] = disc;

  const winningLine = findWinningLine(next);
  const moveCount = state.moveCount + 1;

  if (winningLine) {
    return {
      ok: true,
      state: {
        board: next,
        currentTurn: otherDisc(disc),
        status: 'WON',
        winner: disc,
        winningLine,
        moveCount,
      },
    };
  }

  const full = next.every((cell) => cell !== null);
  return {
    ok: true,
    state: {
      board: next,
      currentTurn: otherDisc(disc),
      status: full ? 'DRAW' : 'IN_PROGRESS',
      winner: null,
      winningLine: null,
      moveCount,
    },
  };
}

// Medium difficulty bot. Order of checks:
//   1. take a win if one exists,
//   2. block the opponent's win if they have one next move,
//   3. otherwise pick the column with the best window score, preferring the centre.
// Ties are broken by centre preference, so the bot is deterministic.
const CENTRE_ORDER = [3, 2, 4, 1, 5, 0, 6] as const;

export function chooseBotColumn(state: GameState, disc: Disc): number {
  const options = availableColumns(state.board);
  if (options.length === 0) throw new Error('No legal column: the board is full.');

  // First column (centre first) where `who` would win on the next drop.
  const winningColumnFor = (who: Disc): number | null => {
    for (const column of CENTRE_ORDER) {
      const result = makeMove({ ...state, currentTurn: who }, column, who);
      if (result.ok && result.state.status === 'WON') return column;
    }
    return null;
  };

  const winning = winningColumnFor(disc);
  if (winning !== null) return winning;

  const block = winningColumnFor(otherDisc(disc));
  if (block !== null) return block;

  let bestColumn = options[0];
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const column of CENTRE_ORDER) {
    if (!options.includes(column)) continue;
    const result = makeMove(state, column, disc);
    if (!result.ok) continue;
    const score = scoreBoard(result.state.board, disc);
    if (score > bestScore) {
      bestScore = score;
      bestColumn = column;
    }
  }
  return bestColumn;
}

// Counts 2-in-a-row and 3-in-a-row windows for `disc`, minus the same for the
// opponent. A window is four cells in a line with no opposing disc in it.
function scoreBoard(board: Board, disc: Disc): number {
  const opponent = otherDisc(disc);
  let score = 0;
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      for (const [dRow, dColumn] of DIRECTIONS) {
        const cells: Cell[] = [];
        let inside = true;
        for (let step = 0; step < 4; step += 1) {
          const r = row + dRow * step;
          const c = column + dColumn * step;
          if (r < 0 || r >= ROWS || c < 0 || c >= COLUMNS) {
            inside = false;
            break;
          }
          cells.push(board[cellIndex(r, c)]);
        }
        if (!inside) continue;
        const mine = cells.filter((cell) => cell === disc).length;
        const theirs = cells.filter((cell) => cell === opponent).length;
        if (theirs === 0) score += windowWeight(mine);
        if (mine === 0) score -= windowWeight(theirs);
      }
    }
  }
  return score;
}

function windowWeight(count: number): number {
  if (count === 3) return 5;
  if (count === 2) return 2;
  if (count === 1) return 1;
  return 0;
}
