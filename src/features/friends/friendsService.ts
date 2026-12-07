import { getSupabaseClient } from '../../services/supabase/client';
import { avatarPublicUrl } from '../player/types';
import { validateUsername } from '../player/validation';

export type FriendSearchResult = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

export type FriendEntry = {
  friendshipId: string;
  otherId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  lastSeenAt: string;
  status: 'accepted' | 'pending';
  direction: 'incoming' | 'outgoing';
};

// Online = heartbeat in the last 2 minutes (see touch_presence).
export const ONLINE_WINDOW_MS = 2 * 60 * 1000;

export function isOnline(lastSeenAt: string, now: number): boolean {
  const seen = Date.parse(lastSeenAt);
  return !Number.isNaN(seen) && now - seen <= ONLINE_WINDOW_MS;
}

function friendshipError(message: string): string {
  if (message.includes('user_not_found')) return 'No user found with this username.';
  if (message.includes('self_request')) return 'You cannot send a request to yourself.';
  if (message.includes('already_connected')) return 'You are already connected or a request is pending.';
  if (message.includes('rate_limited')) return "Today's request limit has been reached. Please try again later.";
  if (message.includes('request_not_found')) return 'This request no longer exists.';
  return 'Something went wrong. Please try again.';
}

export async function findPlayerByUsername(username: string): Promise<FriendSearchResult | null> {
  const validation = validateUsername(username);
  if (!validation.valid) throw new Error(validation.error);

  const { data, error } = await getSupabaseClient().rpc('find_player_by_username', {
    p_username: validation.value,
  });
  if (error) throw new Error('Search failed. Please try again.');

  const row = (data as Array<{ id: string; username: string; display_name: string; avatar_path: string | null }>)?.[0];
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: avatarPublicUrl(row.avatar_path),
  };
}

export async function sendFriendRequest(username: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('send_friend_request', {
    p_username: username.trim().toLowerCase(),
  });
  if (error) throw new Error(friendshipError(error.message));
}

export async function listFriendships(): Promise<FriendEntry[]> {
  const { data, error } = await getSupabaseClient().rpc('list_friendships');
  if (error) throw new Error('Friends could not be loaded.');

  type Row = {
    friendship_id: string;
    other_id: string;
    username: string;
    display_name: string;
    avatar_path: string | null;
    last_seen_at: string;
    status: 'accepted' | 'pending';
    direction: 'incoming' | 'outgoing';
  };
  return ((data ?? []) as Row[]).map((row) => ({
    friendshipId: row.friendship_id,
    otherId: row.other_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: avatarPublicUrl(row.avatar_path),
    lastSeenAt: row.last_seen_at,
    status: row.status,
    direction: row.direction,
  }));
}

export async function respondToFriendRequest(friendshipId: string, accept: boolean): Promise<void> {
  const { error } = await getSupabaseClient().rpc('respond_friend_request', {
    p_id: friendshipId,
    p_accept: accept,
  });
  if (error) throw new Error(friendshipError(error.message));
}

export async function removeFriend(otherId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('remove_friendship', { p_other: otherId });
  if (error) throw new Error('Could not remove friend. Please try again.');
}
