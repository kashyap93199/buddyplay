// Pure helpers for room realtime events, merge rules, and fallback polling.
// No Supabase or React imports: this module is unit-tested under plain Node.
import type { Room } from './types';

export type RoomExpiryReason = 'GAME_INACTIVE' | 'ROOM_INACTIVE';

// Shape emitted by the room-expiry v2 proposal (realtime.send, event 'room_event'):
//   { type: 'room_expired', roomId: <uuid>, reason: 'GAME_INACTIVE' | 'ROOM_INACTIVE' }
// Shape emitted by leave_room in the current migrations:
//   { type: 'player_left', roomId: <uuid>, playerId: <uuid>, hostId: <uuid> }
export type RoomRealtimeSignal =
  | { type: 'room_expired'; reason: RoomExpiryReason | null }
  | { type: 'player_left'; playerId: string };

const expiryReasons: ReadonlySet<string> = new Set<RoomExpiryReason>([
  'GAME_INACTIVE',
  'ROOM_INACTIVE',
]);

export function sameRoomId(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  return left.length > 0 && left === right;
}

// Returns a validated signal, or null when the event is for another room,
// has an unknown type, or is malformed. A room_expired event with a missing or
// unknown reason is still returned (reason: null) because the room is expired
// either way; callers must not invent a reason for it.
export function parseRoomRealtimeEvent(
  payload: unknown,
  roomId: string,
): RoomRealtimeSignal | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const event = payload as Record<string, unknown>;
  if (!sameRoomId(event.roomId, roomId)) return null;

  if (event.type === 'room_expired') {
    const reason =
      typeof event.reason === 'string' && expiryReasons.has(event.reason)
        ? (event.reason as RoomExpiryReason)
        : null;
    return { type: 'room_expired', reason };
  }

  if (event.type === 'player_left') {
    if (typeof event.playerId !== 'string' || event.playerId.length === 0) {
      return null;
    }
    return { type: 'player_left', playerId: event.playerId };
  }

  return null;
}

// Reducer for the realtime end signal shown on the game screen. Idempotent:
// applying the same event twice gives the same state, so duplicate or replayed
// events are harmless. A room_expired signal supersedes a player_left signal.
// A player_left signal from the viewer's own player is ignored.
export function nextEndSignal(
  current: RoomRealtimeSignal | null,
  incoming: RoomRealtimeSignal,
  viewerId: string,
): RoomRealtimeSignal | null {
  if (incoming.type === 'room_expired') {
    return current?.type === 'room_expired' ? current : incoming;
  }
  if (incoming.playerId === viewerId) return current;
  return current ?? incoming;
}

// EXPIRED is terminal for a room: no RPC moves a room out of EXPIRED. A stale
// load (for example an in-flight poll that started before the expiry) must not
// bring an expired room back to an active state.
export function mergeLoadedRoom(
  current: Room | null,
  next: Room | null,
): Room | null {
  if (
    current &&
    next &&
    current.id === next.id &&
    current.status === 'EXPIRED' &&
    next.status !== 'EXPIRED'
  ) {
    return current;
  }
  return next;
}

// Runs `tick` every `intervalMs` until the returned function is called.
// Calling the stop function more than once is safe.
export function startFallbackPolling(
  tick: () => void,
  intervalMs: number,
): () => void {
  const timer = setInterval(tick, intervalMs);
  let stopped = false;

  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
  };
}
