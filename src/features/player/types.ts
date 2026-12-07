import { getSupabaseUrl } from '../../services/supabase/client';

export type Player = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  readReceipts: boolean;
  createdAt: string;
  lastSeenAt: string;
};

export type PlayerRow = {
  id: string;
  username: string | null;
  display_name: string;
  avatar_path: string | null;
  read_receipts: boolean;
  created_at: string;
  last_seen_at: string;
};

export function avatarPublicUrl(path: string | null): string | null {
  if (!path) return null;
  return `${getSupabaseUrl()}/storage/v1/object/public/avatars/${path}`;
}

// A row without a username is an unfinished signup (email created, profile not saved yet).
export function toPlayer(row: PlayerRow): Player | null {
  if (!row.username) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: avatarPublicUrl(row.avatar_path),
    readReceipts: row.read_receipts,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}
