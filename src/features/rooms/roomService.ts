import type { GameId } from './types';
import { getSupabaseClient } from '../../services/supabase/client';
import { isAcceptableRoomResponse } from './roomResponse';
import {
  RoomOperationError,
  type Room,
  type RoomErrorCode,
  type RoomMember,
  type RoomOperationInput,
  type RoomResponse,
} from './types';

type ErrorPayload = {
  code?: RoomErrorCode;
  message?: string;
};

const memberColumns =
  'room_id, player_id, joined_at, connection_status, role, players!inner(display_name, last_seen_at)';

type RoomMemberRow = {
  room_id: string;
  player_id: string;
  joined_at: string;
  connection_status: 'online' | 'offline';
  role: 'host' | 'player';
  players:
    | {
        display_name: string;
        last_seen_at: string;
      }
    | Array<{
        display_name: string;
        last_seen_at: string;
      }>;
};

function toRoomMember(row: RoomMemberRow): RoomMember {
  const player = Array.isArray(row.players) ? row.players[0] : row.players;

  return {
    roomId: row.room_id,
    playerId: row.player_id,
    displayName: player?.display_name ?? 'Buddy',
    role: row.role,
    connectionStatus: row.connection_status,
    joinedAt: row.joined_at,
    lastSeenAt: player?.last_seen_at ?? row.joined_at,
  };
}

async function parseErrorResponse(response: Response): Promise<ErrorPayload> {
  try {
    return (await response.json()) as ErrorPayload;
  } catch {
    return {};
  }
}

export async function performRoomOperation(
  input: RoomOperationInput,
): Promise<RoomResponse> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke<RoomResponse>(
    'room-operations',
    { body: input },
  );

  if (!error) {
    if (!isAcceptableRoomResponse(data, input.action)) {
      throw new RoomOperationError(
        'ROOM_OPERATION_FAILED',
        'We could not update the room. Please try again.',
        500,
        data,
      );
    }
    return data;
  }

  const context = error.context;
  if (context instanceof Response) {
    const payload = await parseErrorResponse(context);
    const code = payload.code ?? 'ROOM_OPERATION_FAILED';
    throw new RoomOperationError(
      code,
      payload.message ?? 'We could not update the room. Please try again.',
      context.status,
      payload,
    );
  }

  throw new RoomOperationError(
    'NETWORK_ERROR',
    'We could not reach the room. Check your connection and try again.',
    0,
    error,
  );
}

export async function loadRoom(roomId: string): Promise<Room | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('rooms')
    .select(
      'id, code, game_id, host_id, status, capacity, current_match_id, created_at, last_activity_at',
    )
    .eq('id', roomId)
    .maybeSingle();

  if (error) {
    throw new RoomOperationError(
      'ROOM_OPERATION_FAILED',
      'We could not load this room. Please try again.',
      500,
      error,
    );
  }

  if (!data) return null;

  return {
    id: data.id,
    code: data.code,
    gameId: data.game_id as GameId,
    hostId: data.host_id,
    status: data.status,
    capacity: data.capacity,
    currentMatchId: data.current_match_id,
    createdAt: data.created_at,
    lastActivityAt: data.last_activity_at,
  };
}

export async function loadRoomMembers(roomId: string): Promise<RoomMember[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('room_players')
    .select(memberColumns)
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true })
    .returns<RoomMemberRow[]>();

  if (error) {
    throw new RoomOperationError(
      'ROOM_OPERATION_FAILED',
      'We could not load the players in this room.',
      500,
      error,
    );
  }

  return (data ?? []).map(toRoomMember);
}

export function createRoom(gameId: GameId = 'tic-tac-toe'): Promise<RoomResponse> {
  return performRoomOperation({ action: 'create', gameId });
}

export function joinRoom(code: string): Promise<RoomResponse> {
  return performRoomOperation({
    action: 'join',
    code: code.trim().toUpperCase(),
  });
}

export function leaveRoom(roomId: string): Promise<RoomResponse> {
  return performRoomOperation({ action: 'leave', roomId });
}

export function startRoom(roomId: string): Promise<RoomResponse> {
  return performRoomOperation({ action: 'start', roomId });
}

export function heartbeatRoom(roomId: string): Promise<RoomResponse> {
  return performRoomOperation({ action: 'heartbeat', roomId });
}

// The signed-in player's room that is still open (not completed or expired), or null.
export async function loadMyActiveRoom(): Promise<Room | null> {
  const { data, error } = await getSupabaseClient().rpc('my_active_room');
  if (error) {
    throw new Error('Active room could not be loaded.');
  }
  return (data ?? null) as Room | null;
}
