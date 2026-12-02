-- Recover room hosting after a host stops sending activity heartbeats.
--
-- A 45-second grace period avoids host changes during brief network hiccups.
-- Browser clients still cannot execute these functions directly.

begin;

create or replace function public.recover_stale_room_host(
  p_room_id uuid,
  p_player_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_current_host uuid;
  v_host_last_seen timestamptz;
  v_is_member boolean;
  v_new_host uuid;
begin
  select rooms.host_id, host_player.last_seen_at
  into v_current_host, v_host_last_seen
  from public.rooms
  join public.players as host_player on host_player.id = rooms.host_id
  where rooms.id = p_room_id
    and rooms.status not in ('COMPLETED', 'EXPIRED')
  for update of rooms;

  if not found then return false; end if;

  select exists (
    select 1
    from public.room_players
    where room_id = p_room_id and player_id = p_player_id
  ) into v_is_member;

  if not v_is_member then return false; end if;
  if v_current_host = p_player_id then return false; end if;
  if v_host_last_seen >= pg_catalog.now() - interval '45 seconds' then
    return false;
  end if;

  select room_players.player_id
  into v_new_host
  from public.room_players
  join public.players on players.id = room_players.player_id
  where room_players.room_id = p_room_id
    and room_players.player_id <> v_current_host
    and players.last_seen_at >= pg_catalog.now() - interval '45 seconds'
  order by room_players.joined_at asc, room_players.player_id asc
  limit 1;

  if v_new_host is null then return false; end if;

  update public.rooms
  set
    host_id = v_new_host,
    status = case when status = 'READY' then 'WAITING' else status end,
    last_activity_at = pg_catalog.now()
  where id = p_room_id and host_id = v_current_host;

  update public.room_players
  set role = case
    when player_id = v_new_host then 'host'
    when player_id = v_current_host then 'player'
    else role
  end
  where room_id = p_room_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'host_changed',
      'roomId', p_room_id,
      'playerId', v_new_host,
      'previousHostId', v_current_host
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );

  return true;
end;
$$;

create or replace function public.heartbeat_room(
  p_room_id uuid,
  p_player_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_room_status text;
  v_is_member boolean;
begin
  select rooms.status, true
  into v_room_status, v_is_member
  from public.room_players
  join public.rooms on rooms.id = room_players.room_id
  where room_players.room_id = p_room_id
    and room_players.player_id = p_player_id;

  if not coalesce(v_is_member, false) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_MEMBER');
  end if;

  if v_room_status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  if v_room_status = 'COMPLETED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_UNAVAILABLE');
  end if;

  update public.players
  set last_seen_at = pg_catalog.now()
  where id = p_player_id;

  perform public.recover_stale_room_host(p_room_id, p_player_id);

  update public.room_players
  set connection_status = 'online'
  where room_id = p_room_id and player_id = p_player_id;

  update public.rooms
  set last_activity_at = pg_catalog.now()
  where id = p_room_id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'room', public.room_payload(p_room_id)
  );
end;
$$;

revoke all on function public.recover_stale_room_host(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.recover_stale_room_host(uuid, uuid)
  to service_role;

revoke all on function public.heartbeat_room(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.heartbeat_room(uuid, uuid)
  to service_role;

commit;
