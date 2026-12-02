export type Player = {
  id: string;
  displayName: string;
  createdAt: string;
  lastSeenAt: string;
};

export type PlayerRow = {
  id: string;
  display_name: string;
  created_at: string;
  last_seen_at: string;
};

export function toPlayer(row: PlayerRow): Player {
  return {
    id: row.id,
    displayName: row.display_name,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}
