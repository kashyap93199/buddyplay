// Dots & Boxes rules (5x5 dots, 4x4 boxes, 40 lines). Pure functions with no
// React or Supabase imports. The server re-runs the same rules in
// public.dots_move, so keep the line and box numbering in step with that file.
//
// Numbering:
// - Horizontal lines 0..19: line = row * 4 + col (row 0..4, col 0..3).
// - Vertical lines 20..39: line = 20 + row * 5 + col (row 0..3, col 0..4).
// - Boxes 0..15: box = row * 4 + col.
//
// Turn rules:
// - Drawing a line that completes one or more boxes keeps the turn.
// - Any other line passes the turn.
// - The game ends when every box is owned. Most boxes wins; equal is a draw.

export const BOX_SIDE = 4;
export const LINE_COUNT = 40;
export const BOX_COUNT = 16;

export type Player = 'P1' | 'P2';
export type GameStatus = 'IN_PROGRESS' | 'WON' | 'DRAW';

export type LineRejection = 'OUT_OF_BOUNDS' | 'LINE_TAKEN' | 'GAME_OVER' | 'WRONG_TURN';

export type GameState = {
  lines: readonly boolean[];
  owners: readonly (Player | null)[];
  currentTurn: Player;
  score: Record<Player, number>;
  status: GameStatus;
  winner: Player | null;
};

export type LineResult =
  | { ok: true; state: GameState; completed: number[] }
  | { ok: false; reason: LineRejection };

// Line numbers by position. Row and column are zero-based.
// Horizontal lines: 5 rows of dots, 4 segments per row.
export function horizontalLine(row: number, col: number): number {
  return row * 4 + col;
}

// Vertical lines: 4 rows of boxes, 5 vertical segments per row.
export function verticalLine(row: number, col: number): number {
  return 20 + row * 5 + col;
}

export function otherPlayer(player: Player): Player {
  return player === 'P1' ? 'P2' : 'P1';
}

// The four sides of a box: top, bottom, left, right.
export function boxSides(box: number): number[] {
  const row = Math.floor(box / BOX_SIDE);
  const col = box % BOX_SIDE;
  return [row * 4 + col, (row + 1) * 4 + col, 20 + row * 5 + col, 20 + row * 5 + col + 1];
}

// The boxes a line touches: one box for an edge line, two for an inner line.
export function boxesForLine(line: number): number[] {
  const boxes: number[] = [];
  if (line < 20) {
    const row = Math.floor(line / 4);
    const col = line % 4;
    if (row >= 1) boxes.push((row - 1) * 4 + col);
    if (row <= 3) boxes.push(row * 4 + col);
  } else {
    const v = line - 20;
    const row = Math.floor(v / 5);
    const col = v % 5;
    if (col >= 1) boxes.push(row * 4 + col - 1);
    if (col <= 3) boxes.push(row * 4 + col);
  }
  return boxes;
}

export function createInitialGame(): GameState {
  return {
    lines: Array.from({ length: LINE_COUNT }, () => false),
    owners: Array.from({ length: BOX_COUNT }, () => null),
    currentTurn: 'P1',
    score: { P1: 0, P2: 0 },
    status: 'IN_PROGRESS',
    winner: null,
  };
}

export function drawLine(state: GameState, line: number, player: Player): LineResult {
  if (state.status !== 'IN_PROGRESS') return { ok: false, reason: 'GAME_OVER' };
  if (player !== state.currentTurn) return { ok: false, reason: 'WRONG_TURN' };
  if (!Number.isInteger(line) || line < 0 || line >= LINE_COUNT) {
    return { ok: false, reason: 'OUT_OF_BOUNDS' };
  }
  if (state.lines[line]) return { ok: false, reason: 'LINE_TAKEN' };

  const lines = [...state.lines];
  lines[line] = true;
  const owners = [...state.owners];
  const completed: number[] = [];
  for (const box of boxesForLine(line)) {
    if (owners[box] === null && boxSides(box).every((side) => lines[side])) {
      owners[box] = player;
      completed.push(box);
    }
  }

  const score = { ...state.score, [player]: state.score[player] + completed.length };
  const next: GameState = {
    lines,
    owners,
    currentTurn: completed.length > 0 ? player : otherPlayer(player),
    score,
    status: 'IN_PROGRESS',
    winner: null,
  };
  return { ok: true, completed, state: finishIfDone(next) };
}

function finishIfDone(state: GameState): GameState {
  if (state.owners.some((owner) => owner === null)) return state;
  if (state.score.P1 === state.score.P2) return { ...state, status: 'DRAW', winner: null };
  const winner: Player = state.score.P1 > state.score.P2 ? 'P1' : 'P2';
  return { ...state, status: 'WON', winner };
}

// How many sides of a box are drawn.
function sidesDrawn(lines: readonly boolean[], box: number): number {
  return boxSides(box).filter((side) => lines[side]).length;
}

// A line is "safe" when drawing it does not leave any box with three sides.
export function isSafeLine(state: GameState, line: number): boolean {
  if (state.lines[line]) return false;
  const lines = [...state.lines];
  lines[line] = true;
  return boxesForLine(line).every((box) => sidesDrawn(lines, box) < 3);
}

// Medium bot: take a box when one is available (most of the time), otherwise
// play a safe line, otherwise give up the smallest number of boxes it can.
export function chooseBotLine(state: GameState, random: () => number = Math.random): number {
  const undrawn = Array.from({ length: LINE_COUNT }, (_, line) => line).filter(
    (line) => !state.lines[line],
  );
  if (undrawn.length === 0) throw new Error('No line left to draw.');

  const completing = undrawn.filter((line) =>
    boxesForLine(line).some(
      (box) => state.owners[box] === null && sidesDrawn(state.lines, box) === 3,
    ),
  );
  if (completing.length > 0 && random() < 0.85) {
    return completing[Math.floor(random() * completing.length)];
  }

  const safe = undrawn.filter((line) => isSafeLine(state, line));
  if (safe.length > 0) return safe[Math.floor(random() * safe.length)];

  return undrawn[Math.floor(random() * undrawn.length)];
}
