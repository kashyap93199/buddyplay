import { getSupabaseClient } from '../../services/supabase/client';

export type DirectMessage = {
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  deliveredAt: string | null;
  seenAt: string | null;
  replyToId: string | null;
  // null when the replied message is gone or hidden for this player.
  replyBody: string | null;
};

type DirectMessageRow = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  delivered_at: string | null;
  seen_at: string | null;
  reply_to_id: string | null;
  reply_body: string | null;
};

export type UnreadDirectSummary = {
  friendId: string;
  displayName: string;
  unreadCount: number;
  lastBody: string;
  lastAt: string;
};

type UnreadRow = {
  friend_id: string;
  display_name: string;
  unread_count: number;
  last_body: string;
  last_at: string;
};

function toMessage(row: DirectMessageRow): DirectMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    deliveredAt: row.delivered_at,
    seenAt: row.seen_at,
    replyToId: row.reply_to_id,
    replyBody: row.reply_body,
  };
}

function rpcError(error: { message: string } | null, fallback: string): Error {
  const message = error?.message ?? '';
  if (message.includes('rate_limited')) return new Error('Please slow down (up to 5 messages per 10 seconds).');
  if (message.includes('edit_window_closed')) return new Error('The edit window has closed (15 minutes).');
  if (message.includes('invalid_body')) return new Error('Message must be 1 to 300 characters.');
  if (message.includes('invalid_reply')) return new Error('The message you replied to is no longer available.');
  if (message.includes('not_friends')) return new Error('This user is not your friend.');
  if (message.includes('not_allowed')) return new Error('Only the sender can do this.');
  return new Error(fallback);
}

export async function listDirectMessages(friendId: string): Promise<DirectMessage[]> {
  const { data, error } = await getSupabaseClient().rpc('list_direct_messages', {
    p_other: friendId,
    p_limit: 100,
    p_before: null,
  });
  if (error) throw rpcError(error, 'Messages could not be loaded.');
  return ((data ?? []) as DirectMessageRow[]).map(toMessage);
}

export async function sendDirectMessage(friendId: string, body: string, replyToId: string | null = null): Promise<void> {
  const { error } = await getSupabaseClient().rpc('send_direct_message', {
    p_recipient: friendId,
    p_body: body,
    p_reply_to: replyToId,
  });
  if (error) throw rpcError(error, 'Message not sent. Please try again.');
}

export async function editDirectMessage(messageId: string, body: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('edit_direct_message', {
    p_id: messageId,
    p_body: body,
  });
  if (error) throw rpcError(error, 'Message could not be edited.');
}

export async function deleteDirectMessage(messageId: string, scope: 'me' | 'everyone'): Promise<void> {
  const { error } = await getSupabaseClient().rpc('delete_direct_message', {
    p_id: messageId,
    p_scope: scope,
  });
  if (error) throw rpcError(error, 'Message could not be deleted.');
}

export async function markDirectMessagesSeen(friendId: string): Promise<void> {
  await getSupabaseClient().rpc('mark_direct_messages_seen', { p_other: friendId });
}

// Marks the whole thread as read for the notification bell. Works even when read receipts are off.
export async function markDirectMessagesRead(friendId: string): Promise<void> {
  await getSupabaseClient().rpc('mark_direct_messages_read', { p_other: friendId });
}

export async function listUnreadDirectSummary(): Promise<UnreadDirectSummary[]> {
  const { data, error } = await getSupabaseClient().rpc('list_unread_direct_summary');
  if (error) throw new Error('Notifications could not be loaded.');
  return ((data ?? []) as UnreadRow[]).map((row) => ({
    friendId: row.friend_id,
    displayName: row.display_name,
    unreadCount: row.unread_count,
    lastBody: row.last_body,
    lastAt: row.last_at,
  }));
}
