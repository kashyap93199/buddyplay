import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseBotMove,
  createInitialGame,
  EMPTY_BOARD,
  evaluateBoard,
  getAvailableMoves,
  makeMove,
  otherMark,
  WINNING_LINES,
} from '../src/games/tic-tac-toe/engine.ts';

test('X starts on an empty board', () => {
  const state = createInitialGame();
  assert.equal(state.currentTurn, 'X');
  assert.equal(state.status, 'IN_PROGRESS');
  assert.deepEqual(state.board, EMPTY_BOARD);
  assert.deepEqual(getAvailableMoves(state.board), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
});

test('marks alternate and board updates immutably', () => {
  const initial = createInitialGame();
  const first = makeMove(initial, 0);
  assert.equal(first.ok, true);
  assert.deepEqual(first.state.board, ['X', null, null, null, null, null, null, null, null]);
  assert.deepEqual(initial.board, EMPTY_BOARD, 'original state must not mutate');
  assert.equal(first.state.currentTurn, 'O');

  const second = makeMove(first.state, 4);
  assert.equal(second.ok, true);
  assert.deepEqual(second.state.board, ['X', null, null, null, 'O', null, null, null, null]);
  assert.equal(second.state.currentTurn, 'X');
});

test('rejects occupied cells, wrong turns, out-of-bounds moves', () => {
  let state = createInitialGame();
  const first = makeMove(state, 0);
  assert.equal(first.ok, true);
  state = first.state;

  assert.deepEqual(makeMove(state, 0), { ok: false, reason: 'CELL_OCCUPIED' });
  assert.deepEqual(makeMove(state, 0, 'X'), { ok: false, reason: 'WRONG_TURN' });
  for (const index of [-1, 9, 1.5, Number.NaN]) {
    assert.deepEqual(makeMove(state, index), { ok: false, reason: 'OUT_OF_BOUNDS' });
  }
});

test('detects every winning line for both marks', () => {
  for (const line of WINNING_LINES) {
    for (const mark of ['X', 'O']) {
      const board = [...EMPTY_BOARD];
      for (const index of line) board[index] = mark;
      const outcome = evaluateBoard(board);
      assert.equal(outcome.winner, mark, `${mark} line ${line.join(',')}`);
      assert.deepEqual(outcome.winningLine, line);
    }
  }
});

test('detects a draw only after a full board without a winner', () => {
  let state = createInitialGame();
  for (const index of [0, 1, 2, 4, 3, 5, 7, 6, 8]) {
    const result = makeMove(state, index);
    assert.equal(result.ok, true, `move ${index}`);
    state = result.state;
  }
  assert.equal(state.status, 'DRAW');
  assert.equal(state.winner, null);
  assert.equal(state.moveCount, 9);
});

test('game ends immediately on a win and rejects later moves', () => {
  let state = createInitialGame();
  for (const index of [0, 3, 1, 4, 2]) {
    const result = makeMove(state, index);
    assert.equal(result.ok, true);
    state = result.state;
  }
  assert.equal(state.status, 'WON');
  assert.equal(state.winner, 'X');
  assert.deepEqual(state.winningLine, [0, 1, 2]);
  assert.deepEqual(makeMove(state, 8), { ok: false, reason: 'GAME_OVER' });
});

test('otherMark switches between X and O', () => {
  assert.equal(otherMark('X'), 'O');
  assert.equal(otherMark('O'), 'X');
});

test('bot wins when possible and blocks an immediate human win', () => {
  const winning = ['O', 'O', null, 'X', 'X', null, null, null, null];
  assert.equal(chooseBotMove(winning, 'O'), 2);

  const blocking = ['X', 'X', null, 'O', null, null, null, null, null];
  assert.equal(chooseBotMove(blocking, 'O'), 2);
});

test('bot prefers center then corners and never chooses an occupied cell', () => {
  assert.equal(chooseBotMove(EMPTY_BOARD, 'O'), 4);
  const afterCenter = ['X', null, null, null, 'O', null, null, null, null];
  assert.equal(chooseBotMove(afterCenter, 'O'), 2);
  assert.equal(chooseBotMove(Array(9).fill('X'), 'O'), null);
});

test('bot move is always valid for sampled in-progress states', () => {
  const sampleBoards = [
    ['X', null, null, null, null, null, null, null, null],
    ['X', 'O', 'X', null, 'O', null, null, null, null],
    ['O', 'X', 'O', 'X', 'X', 'O', null, null, null],
  ];

  for (const rawBoard of sampleBoards) {
    const board = rawBoard;
    const move = chooseBotMove(board, 'O');
    const state = {
      ...createInitialGame(),
      board,
      currentTurn: 'O',
      moveCount: board.filter(Boolean).length,
    };
    if (move === null) {
      assert.equal(getAvailableMoves(board).length, 0);
    } else {
      const result = makeMove(state, move, 'O');
      assert.equal(result.ok, true, `bot should choose a valid move: ${move}`);
    }
  }
});
