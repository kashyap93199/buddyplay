// Pure view model for the multiplayer game screen. Decides what the player may
// do (move, rematch, leave) and what message to show after a room or match ends.
// Kept free of Supabase and React imports so it can be unit-tested under Node.
import type { Room, RoomMember } from '../rooms/types';
import type { RoomRealtimeSignal } from '../rooms/roomRealtime';
import type { Match } from './types';

// 'inactivity'    : the server reported GAME_INACTIVE in a room_expired event.
// 'opponent-left' : the other player left (player_left event, or persisted state
//                   that only leave_room produces: match ABANDONED, room COMPLETED,
//                   opponent no longer in room_players).
// 'unknown'       : the match ended or the room expired, and the cause cannot be
//                   established. Show neutral copy; never guess.
export type EndReason = 'inactivity' | 'opponent-left' | 'unknown';

export type GameViewInput = {
  viewerId: string;
  room: Pick<Room, 'status'> | null;
  match: Match;
  members: ReadonlyArray<Pick<RoomMember, 'playerId'>>;
  signal: RoomRealtimeSignal | null;
};

export type GameView = {
  roomExpired: boolean;
  isCompleted: boolean;
  ended: boolean;
  endReason: EndReason | null;
  viewerMark: 'X' | 'O' | null;
  canMove: boolean;
  canRequestRematch: boolean;
  primaryAction: 'none' | 'new-room' | 'back-to-rooms';
  statusTone: 'neutral' | 'turn' | 'success' | 'danger' | 'draw';
  statusHeading: string;
  statusDetail: string;
  notice: string | null;
};

export const ROOMS_PATH = '/rooms';

type GameCopy = {
  win: [string, string];
  lose: [string, string];
  draw: [string, string];
  yourTurn: [string, string];
  waiting: [string, string];
};

// Tic-tac-toe wording is unchanged. Each new game has its own words.
const COPY: Record<Match['gameId'], GameCopy> = {
  'tic-tac-toe': {
    win: ['You win!', 'Three in a row. Great game.'],
    lose: ['Buddy wins!', 'Good game. Ready for another round?'],
    draw: ['It’s a draw!', 'No empty squares left.'],
    yourTurn: ['Your turn', 'Choose any empty square.'],
    waiting: ['Buddy’s turn', 'Wait for your buddy to choose a square.'],
  },
  'connect-four': {
    win: ['You win!', 'Four in a row. Nicely played.'],
    lose: ['Buddy wins!', 'Good game. Ready for another round?'],
    draw: ['It’s a draw!', 'The board is full. Evenly matched.'],
    yourTurn: ['Your turn', 'Drop a disc in any column that is not full.'],
    waiting: ['Buddy’s turn', 'Wait for your buddy to drop a disc.'],
  },
  'memory-match': {
    win: ['You win!', 'You found more pairs. Nicely remembered.'],
    lose: ['Buddy wins!', 'Buddy found more pairs this time.'],
    draw: ['It’s a draw!', 'Equal pairs. Evenly matched.'],
    yourTurn: ['Your turn', 'Flip any face-down card.'],
    waiting: ['Buddy’s turn', 'Wait for your buddy to flip a card.'],
  },
  'dots-and-boxes': {
    win: ['You win!', 'You claimed more boxes. Sharp lines.'],
    lose: ['Buddy wins!', 'Buddy claimed more boxes this time.'],
    draw: ['It’s a draw!', 'Equal boxes. Evenly matched.'],
    yourTurn: ['Your turn', 'Draw a line. Finish a box to keep your turn.'],
    waiting: ['Buddy’s turn', 'Wait for your buddy to draw a line.'],
  },
  'stone-paper-scissors': {
    win: ['You win the match!', 'First to three round wins.'],
    lose: ['Buddy wins!', 'Buddy reached three round wins first.'],
    draw: ['It’s a draw!', 'The match ended evenly.'],
    yourTurn: ['Your pick', 'Choose stone, paper, or scissors.'],
    waiting: ['Waiting for your buddy', 'Your pick is locked in.'],
  },
};

// Whether this viewer may act now. Stone Paper Scissors is simultaneous: both
// players pick, and a seat may act until its own pick is in.
function canViewerAct(match: Match, viewerId: string, viewerMark: 'X' | 'O' | null): boolean {
  if (match.gameId === 'stone-paper-scissors') {
    if (viewerMark === null || match.status !== 'ACTIVE') return false;
    return !match.board.pending[viewerMark === 'X' ? 'P1' : 'P2'];
  }
  return match.currentTurn === viewerId;
}

function viewerMarkFor(match: Match, viewerId: string): 'X' | 'O' | null {
  if (match.playerXId === viewerId) return 'X';
  if (match.playerOId === viewerId) return 'O';
  return null;
}

function opponentIdFor(match: Match, viewerId: string): string | null {
  const mark = viewerMarkFor(match, viewerId);
  if (mark === 'X') return match.playerOId;
  if (mark === 'O') return match.playerXId;
  return null;
}

export function resolveEndReason(input: GameViewInput): EndReason | null {
  const { viewerId, match, room, members, signal } = input;

  if (signal?.type === 'room_expired') {
    return signal.reason === 'GAME_INACTIVE' ? 'inactivity' : 'unknown';
  }

  const opponentId = opponentIdFor(match, viewerId);
  if (
    signal?.type === 'player_left' &&
    opponentId !== null &&
    signal.playerId === opponentId
  ) {
    return 'opponent-left';
  }

  if (match.status === 'ABANDONED') {
    const viewerIsMember = members.some((m) => m.playerId === viewerId);
    const opponentIsMember =
      opponentId !== null && members.some((m) => m.playerId === opponentId);

    if (
      room?.status === 'COMPLETED' &&
      viewerIsMember &&
      opponentId !== null &&
      !opponentIsMember
    ) {
      return 'opponent-left';
    }
    return 'unknown';
  }

  return null;
}

export function deriveGameView(input: GameViewInput): GameView {
  const { viewerId, match, room, signal } = input;

  const roomExpired =
    room?.status === 'EXPIRED' || signal?.type === 'room_expired';
  const endReason = resolveEndReason(input);
  const viewerMark = viewerMarkFor(match, viewerId);
  const isCompleted = match.status === 'COMPLETED';
  const ended =
    !isCompleted &&
    (match.status === 'ABANDONED' ||
      roomExpired ||
      endReason === 'opponent-left' ||
      endReason === 'inactivity');
  const isMyTurn =
    !ended &&
    !roomExpired &&
    match.status === 'ACTIVE' &&
    canViewerAct(match, viewerId, viewerMark);
  const copy = COPY[match.gameId];

  const canMove = isMyTurn && viewerMark !== null;
  const canRequestRematch = isCompleted && !roomExpired;

  let primaryAction: GameView['primaryAction'] = 'none';
  if (roomExpired) {
    primaryAction = 'back-to-rooms';
  } else if (ended || isCompleted) {
    primaryAction = 'new-room';
  }

  let statusTone: GameView['statusTone'] = 'neutral';
  let statusHeading = 'Waiting for the round…';
  let statusDetail = 'The latest board is shown.';
  let notice: string | null = null;

  if (isCompleted) {
    if (match.winnerId === viewerId) {
      [statusHeading, statusDetail] = copy.win;
      statusTone = 'success';
    } else if (match.winnerId) {
      [statusHeading, statusDetail] = copy.lose;
      statusTone = 'danger';
    } else {
      [statusHeading, statusDetail] = copy.draw;
      statusTone = 'draw';
    }
    if (roomExpired) {
      notice =
        'This room has expired, so rematches are no longer available.';
    }
  } else if (ended) {
    statusTone = 'neutral';
    if (roomExpired && endReason === 'inactivity') {
      statusHeading = 'Game expired';
      statusDetail = 'This game expired due to inactivity, so the room has closed.';
    } else if (roomExpired) {
      statusHeading = 'This room has expired';
      statusDetail = 'The room has closed, so this game is over.';
    } else if (endReason === 'opponent-left') {
      statusHeading = 'Round ended';
      statusDetail = 'Your buddy left the room, so this match is over.';
    } else {
      statusHeading = 'Round ended';
      statusDetail = 'This match has ended.';
    }
  } else if (isMyTurn) {
    [statusHeading, statusDetail] = copy.yourTurn;
    statusTone = 'turn';
  } else {
    [statusHeading, statusDetail] = copy.waiting;
    statusTone = 'neutral';
  }

  return {
    roomExpired,
    isCompleted,
    ended,
    endReason,
    viewerMark,
    canMove,
    canRequestRematch,
    primaryAction,
    statusTone,
    statusHeading,
    statusDetail,
    notice,
  };
}

// Never move a match backwards. Once a match is COMPLETED or ABANDONED, a stale
// ACTIVE load for the same match must not replace it. ABANDONED does not bump
// state_version, so the version check alone cannot catch this case.
// A rematch creates a new match with a new id, so this rule never blocks it.
export function mergeLoadedMatch(current: Match | null, next: Match): Match {
  if (!current || current.id !== next.id) return next;
  if (current.status !== 'ACTIVE' && next.status === 'ACTIVE') return current;
  if (current.stateVersion > next.stateVersion) return current;
  return next;
}

export type LeaveOutcome = { ok: true } | { ok: false; message: string };

// Leaving must never be blocked by the expired state. On failure the caller
// keeps the leave control enabled and shows the message.
export async function attemptLeaveRoom(
  leave: () => Promise<unknown>,
): Promise<LeaveOutcome> {
  try {
    await leave();
    return { ok: true };
  } catch (cause) {
    return {
      ok: false,
      message:
        cause instanceof Error && cause.message
          ? cause.message
          : 'We could not leave the room. Please try again.',
    };
  }
}
