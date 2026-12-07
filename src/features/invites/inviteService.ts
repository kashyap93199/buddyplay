import { getSupabaseClient } from '../../services/supabase/client';
import { avatarPublicUrl } from '../player/types';

export type RoomInvite = {
  id: string;
  roomId: string;
  roomCode: string;
  gameId: string;
  direction: 'incoming' | 'outgoing';
  otherId: string;
  otherName: string;
  otherAvatarUrl: string | null;
  expiresAt: string;
};

type InviteRow = {
  id: string;
  room_id: string;
  room_code: string;
  game_id: string;
  direction: 'incoming' | 'outgoing';
  other_id: string;
  other_name: string;
  other_avatar_path: string | null;
  expires_at: string;
};

// Error text from room_invites SQL (raise messages are the codes below).
export function inviteError(message: string): string {
  if (message.includes('not_friends')) return 'You can only invite friends.';
  if (message.includes('already_in_room')) return 'This friend is already in the room.';
  if (message.includes('room_not_open')) return 'This room is no longer open.';
  if (message.includes('rate_limited')) return 'Please wait before sending more invites (up to 10 per 10 minutes).';
  if (message.includes('not_in_room')) return 'Join a room first to send invites.';
  if (message.includes('invite_expired')) return 'This invite has expired.';
  if (message.includes('invite_not_found')) return 'This invite no longer exists.';
  if (message.includes('room_not_found')) return 'Room not found.';
  return 'Invite not sent. Please try again.';
}

export async function sendRoomInvite(roomId: string, friendId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('send_room_invite', {
    p_room_id: roomId,
    p_friend_id: friendId,
  });
  if (error) throw new Error(inviteError(error.message));
}

// roomId null: only invites sent to me. roomId set: my outgoing invites for that room.
export async function listRoomInvites(roomId: string | null): Promise<RoomInvite[]> {
  const { data, error } = await getSupabaseClient().rpc('list_room_invites', {
    p_room_id: roomId,
  });
  if (error) throw new Error('Invites could not be loaded.');
  return ((data ?? []) as InviteRow[]).map((row) => ({
    id: row.id,
    roomId: row.room_id,
    roomCode: row.room_code,
    gameId: row.game_id,
    direction: row.direction,
    otherId: row.other_id,
    otherName: row.other_name,
    otherAvatarUrl: avatarPublicUrl(row.other_avatar_path),
    expiresAt: row.expires_at,
  }));
}

// Accept returns the room code. The caller then joins with the normal joinRoom flow.
// Decline returns null.
export async function respondRoomInvite(inviteId: string, accept: boolean): Promise<string | null> {
  const { data, error } = await getSupabaseClient().rpc('respond_room_invite', {
    p_id: inviteId,
    p_accept: accept,
  });
  if (error) throw new Error(inviteError(error.message));
  return typeof data === 'string' ? data : null;
}
