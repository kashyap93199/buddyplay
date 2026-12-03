// Behavior tests for the pure multiplayer view model (no React, no Supabase).
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveGameView } from '../src/features/matches/gameView.ts';

const X = 'player-x';
const O = 'player-o';

function match(overrides = {}) {
  return {
    id: 'match-1',
    roomId: 'room-1',
    gameId: 'tic-tac-toe',
    playerXId: X,
    playerOId: O,
    status: 'ACTIVE',
    board: Array(9).fill(null),
    currentTurn: X,
    stateVersion: 1,
    winnerId: null,
    startedAt: '2026-12-02T10:00:00Z',
    endedAt: null,
    ...overrides,
  };
}

const bothMembers = [{ playerId: X }, { playerId: O }];
const onlyX = [{ playerId: X }];

test('active match: the player whose turn it is can move', () => {
  const view = deriveGameView({ viewerId: X, match: match(), room: { status: 'PLAYING' }, members: bothMembers, signal: null });
  assert.equal(view.canMove, true);
  assert.equal(view.ended, false);
  assert.equal(view.isCompleted, false);
});

test('active match: the other player cannot move on someone else\'s turn', () => {
  const view = deriveGameView({ viewerId: O, match: match(), room: { status: 'PLAYING' }, members: bothMembers, signal: null });
  assert.equal(view.canMove, false);
});

test('completed win: viewer sees the win, can request a rematch, and the match is not "ended" as abandoned', () => {
  const view = deriveGameView({
    viewerId: X,
    match: match({ status: 'COMPLETED', winnerId: X, currentTurn: null }),
    room: { status: 'COMPLETED' },
    members: bothMembers,
    signal: null,
  });
  assert.equal(view.isCompleted, true);
  assert.equal(view.ended, false);
  assert.equal(view.statusHeading, 'You win!');
  assert.equal(view.canRequestRematch, true);
  assert.equal(view.canMove, false);
});

test('completed win for the opponent: loser sees the opponent win', () => {
  const view = deriveGameView({
    viewerId: O,
    match: match({ status: 'COMPLETED', winnerId: X, currentTurn: null }),
    room: { status: 'COMPLETED' },
    members: bothMembers,
    signal: null,
  });
  assert.equal(view.statusHeading, 'Buddy wins!');
});

test('completed draw: separate draw message, no winner', () => {
  const view = deriveGameView({
    viewerId: X,
    match: match({ status: 'COMPLETED', winnerId: null, currentTurn: null }),
    room: { status: 'COMPLETED' },
    members: bothMembers,
    signal: null,
  });
  assert.equal(view.statusHeading, 'It’s a draw!');
  assert.equal(view.canRequestRematch, true);
});

test('abandoned match with the opponent gone from the room: reported as opponent-left', () => {
  const view = deriveGameView({
    viewerId: X,
    match: match({ status: 'ABANDONED', currentTurn: null }),
    room: { status: 'COMPLETED' },
    members: onlyX,
    signal: null,
  });
  assert.equal(view.endReason, 'opponent-left');
  assert.equal(view.ended, true);
  assert.equal(view.canMove, false);
  assert.equal(view.primaryAction, 'new-room');
});

test('abandoned match with unclear cause: neutral "unknown", never guessed', () => {
  const view = deriveGameView({
    viewerId: X,
    match: match({ status: 'ABANDONED', currentTurn: null }),
    room: { status: 'PLAYING' },
    members: bothMembers,
    signal: null,
  });
  assert.equal(view.endReason, 'unknown');
  assert.equal(view.ended, true);
});

test('room expired by inactivity: ended, back to rooms, cannot move', () => {
  const view = deriveGameView({
    viewerId: X,
    match: match(),
    room: { status: 'EXPIRED' },
    members: bothMembers,
    signal: { type: 'room_expired', reason: 'GAME_INACTIVE' },
  });
  assert.equal(view.roomExpired, true);
  assert.equal(view.endReason, 'inactivity');
  assert.equal(view.canMove, false);
  assert.equal(view.primaryAction, 'back-to-rooms');
});
