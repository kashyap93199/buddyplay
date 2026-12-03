// Pure validation of room-operations responses. Kept free of Supabase imports
// so it can be unit-tested under plain Node.
import type { RoomResponse } from './types';

// A successful response must carry ok: true and a room. The one exception is
// 'leave': leave_room returns { ok: true, room: null } when the room row no
// longer exists. In that case the leave still succeeded and the player must
// not be left on a screen with an error.
export function isAcceptableRoomResponse(
  data: unknown,
  action: string,
): data is RoomResponse {
  if (!data || typeof data !== 'object') return false;
  const response = data as { ok?: unknown; room?: unknown };
  if (response.ok !== true) return false;
  if (response.room) return true;
  return action === 'leave';
}
