// Unit tests for the Connect Four rules. Run with:
//   node --experimental-strip-types --test tests/connect-four-engine.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CELL_COUNT,
  availableColumns,
  cellIndex,
  chooseBotColumn,
  createInitialGame,
  findWinningLine,
  landingRow,
  makeMove,
} from '../src/games/connect-four/engine.ts';

// Plays a list of columns, alternating colours from Red. Throws on any rejected move.
function play(columns) {
  let state = createInitialGame();
  for (const column of columns) {
    const result = makeMove(state, column, state.currentTurn);
    assert.equal(result.ok, true, `column ${column} should be legal: ${JSON.stringify(result)}`);
    state = result.state;
  }
  return state;
}

test('starts empty with Red to move', () => {
  const state = createInitialGame();
  assert.equal(state.board.length, CELL_COUNT);
  assert.ok(state.board.every((cell) => cell === null));
  assert.equal(state.currentTurn, 'R');
  assert.equal(state.status, 'IN_PROGRESS');
  assert.equal(state.moveCount, 0);
});

test('a disc falls to the lowest empty row of its column', () => {
  const state = play([3]);
  assert.equal(state.board[cellIndex(5, 3)], 'R');
  assert.equal(landingRow(state.board, 3), 4);
});

test('discs stack upward in the same column', () => {
  const state = play([0, 0, 0]);
  assert.equal(state.board[cellIndex(5, 0)], 'R');
  assert.equal(state.board[cellIndex(4, 0)], 'Y');
  assert.equal(state.board[cellIndex(3, 0)], 'R');
  assert.equal(landingRow(state.board, 0), 2);
});

test('a full column is rejected and the state is unchanged', () => {
  // Fill column 6 with alternating discs (6 moves). Red then tries a 7th disc there.
  const state = play([6, 6, 6, 6, 6, 6]);
  assert.equal(landingRow(state.board, 6), null);
  assert.deepEqual(availableColumns(state.board), [0, 1, 2, 3, 4, 5]);
  const result = makeMove(state, 6, state.currentTurn);
  assert.deepEqual(result, { ok: false, reason: 'COLUMN_FULL' });
});

test('out-of-range and non-integer columns are rejected', () => {
  const state = createInitialGame();
  for (const bad of [-1, 7, 99, 2.5, Number.NaN]) {
    assert.deepEqual(makeMove(state, bad, 'R'), { ok: false, reason: 'OUT_OF_BOUNDS' }, `column ${bad}`);
  }
});

test('the wrong colour cannot move', () => {
  const state = createInitialGame();
  assert.deepEqual(makeMove(state, 0, 'Y'), { ok: false, reason: 'WRONG_TURN' });
});

test('moves after the game is over are rejected', () => {
  // Red wins vertically in column 0.
  const state = play([0, 1, 0, 1, 0, 1, 0]);
  assert.equal(state.status, 'WON');
  assert.deepEqual(makeMove(state, 2, state.currentTurn), { ok: false, reason: 'GAME_OVER' });
});

test('horizontal win is detected with the four winning cells', () => {
  // Red: columns 0-3 on the bottom row. Yellow stacks on column 0.
  const state = play([0, 0, 1, 1, 2, 2, 3]);
  assert.equal(state.status, 'WON');
  assert.equal(state.winner, 'R');
  assert.deepEqual(
    [...state.winningLine].sort((a, b) => a - b),
    [cellIndex(5, 0), cellIndex(5, 1), cellIndex(5, 2), cellIndex(5, 3)],
  );
});

test('vertical win is detected', () => {
  const state = play([4, 5, 4, 5, 4, 5, 4]);
  assert.equal(state.status, 'WON');
  assert.equal(state.winner, 'R');
  assert.equal(state.winningLine.length, 4);
});

test('diagonal win going down-right is detected', () => {
  // Red builds (5,0), (4,1), (3,2), (2,3).
  const state = play([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
  assert.equal(state.status, 'WON', JSON.stringify(state.board));
  assert.equal(state.winner, 'R');
  assert.ok(state.winningLine.includes(cellIndex(2, 3)));
});

test('diagonal win going down-left is detected', () => {
  // Red builds (5,6), (4,5), (3,4), (2,3).
  const state = play([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]);
  assert.equal(state.status, 'WON', JSON.stringify(state.board));
  assert.equal(state.winner, 'R');
  assert.ok(state.winningLine.includes(cellIndex(2, 3)));
});

test('Yellow can win too', () => {
  // Red spreads across columns 0-2 and never makes four. Yellow stacks column 6
  // and wins on its fourth disc (move 8).
  const state = play([0, 6, 1, 6, 2, 6, 0, 6]);
  assert.equal(state.status, 'WON');
  assert.equal(state.winner, 'Y');
});

test('a full board with no line is a draw', () => {
  // A known drawn layout: each column alternates colours in blocks that never make four.
  // Columns are filled top-down in pairs so no line of four forms.
  const pattern = [
    'RRYYRRY',
    'YYRRYYR',
    'RRYYRRY',
    'YYRRYYR',
    'RRYYRRY',
    'YYRRYYR',
  ];
  // Build the board directly and check the rules on the final move.
  const board = Array.from({ length: CELL_COUNT }, () => null);
  for (let row = 0; row < 6; row += 1) {
    for (let column = 0; column < 7; column += 1) {
      board[cellIndex(row, column)] = pattern[row][column];
    }
  }
  // Clear the last cell, so Red's move lands there and fills the board.
  board[cellIndex(0, 6)] = null;
  const state = { board, currentTurn: 'R', status: 'IN_PROGRESS', winner: null, winningLine: null, moveCount: 41 };
  assert.equal(findWinningLine(state.board), null, 'the pattern must not contain a line');
  const result = makeMove(state, 6, 'R');
  assert.equal(result.ok, true);
  assert.equal(result.state.status, 'DRAW');
  assert.equal(result.state.winner, null);
});

test('bot takes an immediate win', () => {
  // Red has three in a row on the bottom row, columns 0-2, and column 3 is open.
  const state = play([0, 6, 1, 6, 2, 5]);
  assert.equal(state.currentTurn, 'R');
  assert.equal(chooseBotColumn(state, 'R'), 3);
});

test('bot blocks the opponent when there is no win for itself', () => {
  // Yellow has three in a row on the bottom row, columns 4-6; Red has no win.
  const state = play([0, 4, 0, 5, 1, 6]);
  assert.equal(state.currentTurn, 'R');
  assert.equal(chooseBotColumn(state, 'R'), 3);
});

test('bot only returns legal columns, even on a crowded board', () => {
  const state = play([3, 3, 3, 3, 3, 3]); // column 3 is full
  const column = chooseBotColumn(state, state.currentTurn);
  assert.ok(availableColumns(state.board).includes(column));
  assert.notEqual(column, 3);
});

test('two bots finish a game without illegal moves', () => {
  let state = createInitialGame();
  let guard = 0;
  while (state.status === 'IN_PROGRESS' && guard < 60) {
    const column = chooseBotColumn(state, state.currentTurn);
    const result = makeMove(state, column, state.currentTurn);
    assert.equal(result.ok, true, `bot picked an illegal column ${column}`);
    state = result.state;
    guard += 1;
  }
  assert.notEqual(state.status, 'IN_PROGRESS', 'game should end within 42 moves');
  assert.ok(state.moveCount <= CELL_COUNT);
});
