// Client calls for Ludo. Room actions reuse roomService. Roll and move return the
// raw match result (no room), so they are called here with their own checks.
import type { Color, LudoState } from '../../games/ludo/engine';
import { getSupabaseClient } from '../../services/supabase/client';
import { performRoomOperation } from '../rooms/roomService';
import type { RoomResponse } from '../rooms/types';

export type LudoSeat = {
  color: Color;
  kind: 'HUMAN' | 'BOT';
  playerId: string | null;
  tookOverFrom: string | null;
  rank: number | null;
};

export type LudoMatchStatus = 'ACTIVE' | 'COMPLETED' | 'ABANDONED';

// Full view for seated humans (ludo_state). Seats are not readable any other way.
export type LudoPayload = {
  matchId: string;
  roomId: string;
  status: LudoMatchStatus;
  stateVersion: number;
  turnDeadline: string | null;
  board: LudoState;
  seats: LudoSeat[];
};

// Cheap refresh: the match row (participants can read it). No seats.
export type LudoMatchRow = {
  matchId: string;
  roomId: string;
  status: LudoMatchStatus;
  stateVersion: number;
  turnDeadline: string | null;
  board: LudoState;
};

export type LudoActionResult = {
  stateVersion: number;
  status: LudoMatchStatus;
  turnDeadline: string | null;
  board: LudoState;
};

export class LudoError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'LudoError';
    this.code = code;
    this.status = status;
  }
}

const messages: Record<string, string> = {
  NOT_A_PARTICIPANT: 'You are not playing in this game.',
  NOT_YOUR_TURN: 'Wait for your turn.',
  STALE_STATE: 'The board changed. It has been refreshed.',
  WRONG_PHASE: 'Roll first, then move.',
  ILLEGAL_TOKEN: 'That token cannot move with this roll. Pick another token.',
  INVALID_DICE: 'The dice roll is not valid. Roll again.',
  GAME_OVER: 'This game is over.',
  GAME_NOT_ACTIVE: 'This game is not active right now.',
  ROOM_EXPIRED: 'This room has expired.',
  BUSY: 'The game is updating. Try again in a moment.',
  SEAT_NOT_DISCONNECTED: 'That player is still connected. Seats can only be taken over after 45 seconds offline.',
  NETWORK_ERROR: 'We could not reach the game. Check your connection and try again.',
};

export function ludoMessage(code: string, fallback?: string): string {
  return messages[code] ?? fallback ?? 'We could not update the game. Please try again.';
}

type ErrorPayload = { code?: string; message?: string };

async function invokeRoom<T>(body: Record<string, unknown>): Promise<T> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke<T & { ok?: unknown }>(
    'room-operations',
    { body },
  );

  if (!error) {
    if (!data || typeof data !== 'object' || (data as { ok?: unknown }).ok !== true) {
      throw new LudoError('ROOM_OPERATION_FAILED', ludoMessage('ROOM_OPERATION_FAILED'), 500);
    }
    return data as T;
  }

  const context = error.context;
  if (context instanceof Response) {
    let payload: ErrorPayload = {};
    try {
      payload = (await context.json()) as ErrorPayload;
    } catch {
      payload = {};
    }
    const code = payload.code ?? 'ROOM_OPERATION_FAILED';
    throw new LudoError(code, ludoMessage(code, payload.message), context.status);
  }

  throw new LudoError('NETWORK_ERROR', ludoMessage('NETWORK_ERROR'), 0);
}

function toMatchRow(raw: Record<string, unknown>): LudoMatchRow {
  return {
    matchId: String(raw.matchId ?? raw.match_id ?? ''),
    roomId: String(raw.roomId ?? raw.room_id ?? ''),
    status: raw.status as LudoMatchStatus,
    stateVersion: Number(raw.stateVersion ?? raw.state_version),
    turnDeadline: (raw.turnDeadline ?? raw.turn_deadline ?? null) as string | null,
    board: raw.board as LudoState,
  };
}

// Full match view for a seated human. Returns null if the match does not exist.
export async function loadLudoState(matchId: string): Promise<LudoPayload | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('ludo_state', { p_match_id: matchId });

  if (error) {
    throw new LudoError('ROOM_OPERATION_FAILED', ludoMessage('ROOM_OPERATION_FAILED'), 500);
  }
  if (!data) return null;

  const raw = data as Record<string, unknown>;
  if (raw.ok !== true) {
    const code = String(raw.code ?? 'NOT_A_PARTICIPANT');
    throw new LudoError(code, ludoMessage(code), 403);
  }

  return {
    ...toMatchRow(raw),
    seats: (raw.seats ?? []) as LudoSeat[],
  };
}

// Cheap refresh of the board row. Participants can read their match.
export async function loadLudoMatchRow(matchId: string): Promise<LudoMatchRow | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('matches')
    .select('id, room_id, status, state_version, turn_deadline, board')
    .eq('id', matchId)
    .maybeSingle<{
      id: string;
      room_id: string;
      status: LudoMatchStatus;
      state_version: number;
      turn_deadline: string | null;
      board: LudoState;
    }>();

  if (error) {
    throw new LudoError('ROOM_OPERATION_FAILED', ludoMessage('ROOM_OPERATION_FAILED'), 500);
  }
  if (!data) return null;

  return {
    matchId: data.id,
    roomId: data.room_id,
    status: data.status,
    stateVersion: data.state_version,
    turnDeadline: data.turn_deadline,
    board: data.board,
  };
}

export async function rollLudo(matchId: string, expectedVersion: number): Promise<LudoActionResult> {
  const raw = await invokeRoom<Record<string, unknown>>({
    action: 'ludo-roll',
    matchId,
    expectedVersion,
  });
  const row = toMatchRow({ matchId, roomId: '', ...raw });
  return {
    stateVersion: row.stateVersion,
    status: row.status,
    turnDeadline: row.turnDeadline,
    board: row.board,
  };
}

// One bot action (a roll or a move) for the seat that is up. Sent by a seated human who is watching.
export async function botStepLudo(matchId: string, expectedVersion: number): Promise<LudoActionResult> {
  const raw = await invokeRoom<Record<string, unknown>>({
    action: 'ludo-bot-step',
    matchId,
    expectedVersion,
  });
  const row = toMatchRow({ matchId, roomId: '', ...raw });
  return {
    stateVersion: row.stateVersion,
    status: row.status,
    turnDeadline: row.turnDeadline,
    board: row.board,
  };
}

export async function moveLudo(
  matchId: string,
  expectedVersion: number,
  tokenIndex: number,
): Promise<LudoActionResult> {
  const raw = await invokeRoom<Record<string, unknown>>({
    action: 'ludo-move',
    matchId,
    expectedVersion,
    tokenIndex,
  });
  const row = toMatchRow({ matchId, roomId: '', ...raw });
  return {
    stateVersion: row.stateVersion,
    status: row.status,
    turnDeadline: row.turnDeadline,
    board: row.board,
  };
}

// Room actions. These responses include the room, so the shared room checks apply.
export function createLudoRoom(): Promise<RoomResponse> {
  return performRoomOperation({ action: 'ludo-create' });
}

export function startLudoRoom(roomId: string, fillBots: boolean): Promise<RoomResponse> {
  return performRoomOperation({ action: 'ludo-start', roomId, fillBots });
}

export function takeOverLudoSeat(roomId: string, color: Color): Promise<RoomResponse> {
  return performRoomOperation({ action: 'ludo-takeover', roomId, color });
}
