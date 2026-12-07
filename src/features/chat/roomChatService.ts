import { getSupabaseClient } from '../../services/supabase/client';

export type RoomChatMessage = {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
};

type RoomChatRow = {
  id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  created_at: string;
};

// Room chat lives on one match. The RPC checks that the caller is a seated human in this match.
export async function listRoomChat(matchId: string): Promise<RoomChatMessage[]> {
  const { data, error } = await getSupabaseClient().rpc('list_room_chat', { p_match_id: matchId });
  if (error) throw new Error('Chat could not be loaded.');
  return ((data ?? []) as RoomChatRow[]).map((row) => ({
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    body: row.body,
    createdAt: row.created_at,
  }));
}

function roomChatError(message: string): string {
  if (message.includes('rate_limited')) return 'Please slow down (up to 5 messages per 10 seconds).';
  if (message.includes('invalid_body')) return 'Message must be 1 to 300 characters.';
  if (message.includes('not_in_match') || message.includes('not_in_room')) return 'Only players in this match can chat.';
  return 'Message not sent. Please try again.';
}

export async function sendRoomChat(matchId: string, body: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('send_room_chat_message', {
    p_match_id: matchId,
    p_body: body,
  });
  if (error) throw new Error(roomChatError(error.message));
}
