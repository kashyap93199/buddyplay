// Sound rules: which sound a state change calls for. Run with:
//   node --experimental-strip-types --test tests/sfx-rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardSfx, matchSfx, outcomeSfx, singleSfx } from '../src/lib/sfxRules.ts';
import { ludoStateSfx, ludoTokenSfx } from '../src/games/ludo/sfxRules.ts';
import { BASE, FINISH } from '../src/games/ludo/engine.ts';

const ttt = (cells) => ({ board: cells, status: 'IN_PROGRESS', winner: null, moveCount: 0 });
const emptyTtt = Array(9).fill(null);

test('tic-tac-toe: a new mark plays place, a reset plays nothing', () => {
  const after = [...emptyTtt];
  after[4] = 'X';
  assert.deepEqual(boardSfx('tic-tac-toe', ttt(emptyTtt), ttt(after)), ['place']);
  assert.deepEqual(boardSfx('tic-tac-toe', ttt(after), ttt(emptyTtt)), []);
  assert.deepEqual(boardSfx('tic-tac-toe', ttt(after), ttt(after)), []);
});

test('connect four: a disc plays drop', () => {
  const after = Array(42).fill(null);
  after[41] = 'R';
  assert.deepEqual(boardSfx('connect-four', Array(42).fill(null), after), ['drop']);
});

test('single-player: win, lose, draw, and nothing once the game is over', () => {
  const live = { ...ttt(emptyTtt) };
  const won = { ...live, status: 'WON', winner: 'X' };
  const lost = { ...live, status: 'WON', winner: 'O' };
  const drawn = { ...live, status: 'DRAW', winner: null };
  assert.deepEqual(singleSfx('tic-tac-toe', live, won, 'X'), ['win']);
  assert.deepEqual(singleSfx('tic-tac-toe', live, lost, 'X'), ['lose']);
  assert.deepEqual(singleSfx('tic-tac-toe', live, drawn, 'X'), ['draw']);
  assert.deepEqual(singleSfx('tic-tac-toe', won, live, 'X'), []);
});

test('memory: a match plays match, a single flip plays flip', () => {
  const base = { score: { P1: 0, P2: 0 }, revealed: [], status: 'IN_PROGRESS', winner: null };
  assert.deepEqual(boardSfx('memory-match', base, { ...base, revealed: [3] }), ['flip']);
  assert.deepEqual(boardSfx('memory-match', { ...base, revealed: [3] }, { ...base, score: { P1: 1, P2: 0 }, revealed: [] }), ['match']);
});

test('dots: a completed box plays box, a new line plays line', () => {
  const base = { lines: [false, false], owners: [null], score: { P1: 0, P2: 0 } };
  assert.deepEqual(boardSfx('dots-and-boxes', base, { ...base, lines: [true, false] }), ['line']);
  assert.deepEqual(boardSfx('dots-and-boxes', base, { ...base, lines: [true, false], score: { P1: 1, P2: 0 } }), ['box']);
});

test('stone-paper-scissors: a pick placed in single-player (string value) plays place, a round plays reveal', () => {
  const base = { score: { P1: 0, P2: 0 }, history: [], pending: { P1: null, P2: null }, status: 'IN_PROGRESS' };
  assert.deepEqual(boardSfx('stone-paper-scissors', base, { ...base, pending: { P1: 'rock', P2: null } }), ['place']);
  assert.deepEqual(boardSfx('stone-paper-scissors', base, { ...base, history: [{ P1: 'stone', P2: 'paper', winner: 'P2' }] }), ['reveal']);
});

test('stone-paper-scissors multiplayer: a hidden pick is true, and placing it plays place', () => {
  const base = { score: { P1: 0, P2: 0 }, history: [], pending: { P1: false, P2: false } };
  assert.deepEqual(boardSfx('stone-paper-scissors', base, { ...base, pending: { P1: true, P2: false } }), ['place']);
});

test('multiplayer: board update plays by version, end plays outcome for the viewer', () => {
  // Connect Four multiplayer boards are plain cell arrays.
  const board = Array(42).fill(null);
  const prev = { id: 'm1', status: 'ACTIVE', stateVersion: 3, winnerId: null, board };
  const dropped = [...board];
  dropped[41] = 'R';
  const moved = { ...prev, stateVersion: 4, board: dropped };
  assert.deepEqual(matchSfx('connect-four', prev, moved, 'me'), ['drop']);
  assert.deepEqual(matchSfx('connect-four', prev, { ...prev }, 'me'), []);
  const won = { ...prev, status: 'COMPLETED', stateVersion: 5, winnerId: 'me' };
  assert.deepEqual(matchSfx('connect-four', prev, won, 'me'), ['win']);
  assert.deepEqual(matchSfx('connect-four', prev, { ...won, winnerId: 'them' }, 'me'), ['lose']);
  assert.deepEqual(matchSfx('connect-four', prev, { ...won, winnerId: null }, 'me'), ['draw']);
  assert.deepEqual(matchSfx('connect-four', prev, { ...prev, id: 'other' }, 'me'), []);
});

test('outcomeSfx draw wins over winner', () => {
  assert.deepEqual(outcomeSfx('me', 'me', true), ['draw']);
});

// Ludo token sounds.
const tokens = (red, green = [BASE, BASE, BASE, BASE]) => ({ red, green });

test('ludo: a token leaving the yard or moving on the loop plays hop', () => {
  assert.deepEqual(ludoTokenSfx(tokens([BASE, BASE, BASE, BASE]), tokens([0, BASE, BASE, BASE])), ['hop']);
  assert.deepEqual(ludoTokenSfx(tokens([5, BASE, BASE, BASE]), tokens([11, BASE, BASE, BASE])), ['hop']);
});

test('ludo: a token entering its home lane plays lane (not home)', () => {
  assert.deepEqual(ludoTokenSfx(tokens([48, BASE, BASE, BASE]), tokens([51, BASE, BASE, BASE])), ['lane']);
  // Moving inside the lane is a plain hop.
  assert.deepEqual(ludoTokenSfx(tokens([52, BASE, BASE, BASE]), tokens([54, BASE, BASE, BASE])), ['hop']);
});

test('ludo: reaching the centre plays home', () => {
  assert.deepEqual(ludoTokenSfx(tokens([54, BASE, BASE, BASE]), tokens([FINISH, BASE, BASE, BASE])), ['home']);
});

test('ludo: a capture plays capture, even when the same update also moves', () => {
  assert.deepEqual(ludoTokenSfx(tokens([5, BASE, BASE, BASE], [20, BASE, BASE, BASE]), tokens([8, BASE, BASE, BASE], [BASE, BASE, BASE, BASE])), ['capture']);
});

test('ludo: a token already home does not play again', () => {
  assert.deepEqual(ludoTokenSfx(tokens([FINISH, BASE, BASE, BASE]), tokens([FINISH, BASE, BASE, BASE])), []);
});

const ludoState = (over = {}) => ({
  players: [
    { color: 'red', tokens: [BASE, BASE, BASE, BASE], rank: null },
    { color: 'green', tokens: [BASE, BASE, BASE, BASE], rank: null },
    { color: 'yellow', tokens: [BASE, BASE, BASE, BASE], rank: null },
    { color: 'blue', tokens: [BASE, BASE, BASE, BASE], rank: null },
  ],
  turn: 'red',
  phase: 'ROLL',
  dice: null,
  lastRoll: null,
  sixStreak: 0,
  ranked: [],
  status: 'IN_PROGRESS',
  ...over,
});

test('ludo: a new roll plays dice; the same roll does not replay', () => {
  assert.deepEqual(ludoStateSfx(ludoState(), ludoState({ lastRoll: 4, dice: 4, phase: 'MOVE' }), 'red'), ['dice']);
  const rolled = ludoState({ lastRoll: 4, phase: 'MOVE' });
  assert.deepEqual(ludoStateSfx(rolled, { ...rolled, phase: 'ROLL' }, 'red'), []);
});

test('ludo: a viewer finishing 1st plays win; game over plays gameover once', () => {
  const before = ludoState({ status: 'IN_PROGRESS' });
  const ranked = { ...before, status: 'FINISHED', ranked: ['red'], players: before.players.map((p) => (p.color === 'red' ? { ...p, rank: 1 } : p)) };
  const sounds = ludoStateSfx(before, ranked, 'red');
  assert.ok(sounds.includes('win'));
  assert.ok(sounds.includes('gameover'));
  assert.equal(sounds.filter((s) => s === 'gameover').length, 1);
  assert.equal(ludoStateSfx(ranked, ranked, 'red').length, 0);
});

test('ludo: game over without a win for the viewer does not play win', () => {
  const before = ludoState();
  const ended = { ...before, status: 'FINISHED', players: before.players.map((p) => (p.color === 'green' ? { ...p, rank: 1 } : p)) };
  const sounds = ludoStateSfx(before, ended, 'red');
  assert.ok(sounds.includes('gameover'));
  assert.ok(!sounds.includes('win'));
});
