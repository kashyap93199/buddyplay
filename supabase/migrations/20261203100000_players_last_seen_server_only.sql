-- Presence freshness is written only by the server (heartbeat_room).
-- Clients could previously write their own players.last_seen_at, which made a
-- player look fresh to host recovery without any real activity. The column grant
-- for authenticated is removed. display_name updates are still allowed.

begin;

revoke update (last_seen_at) on public.players from authenticated, anon;

do $$
begin
  if has_column_privilege('authenticated', 'public.players', 'last_seen_at', 'UPDATE')
     or has_column_privilege('anon', 'public.players', 'last_seen_at', 'UPDATE') then
    raise exception 'players_last_seen_server_only: clients can still update last_seen_at';
  end if;
  if not has_column_privilege('authenticated', 'public.players', 'display_name', 'UPDATE') then
    raise exception 'players_last_seen_server_only: display_name update was removed unintentionally';
  end if;
end;
$$;

commit;
