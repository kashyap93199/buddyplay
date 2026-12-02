-- Trusted room operations for BuddyPlay.
--
-- Browser roles remain read-only for rooms and memberships. All mutations are
-- performed by fixed-search-path SECURITY DEFINER functions executable only by
-- service_role through the authenticated room-operations Edge Function.

begin;

create or replace function public.room_payload(p_room_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id', rooms.id,
    'code', rooms.code,
    'gameId', rooms.game_id,
    'hostId', rooms.host_id,
    'status', rooms.status,
    'capacity', rooms.capacity,
    'currentMatchId', rooms.current_match_id,
    'createdAt', rooms.created_at,
    'lastActivityAt', rooms.last_activity_at
  )
  from public.rooms
  where rooms.id = p_room_id;
$$;

create or replace function public.generate_room_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(6);
  v_code text := '';
  v_index integer;
begin
  for v_index in 0..5 loop
    v_code := v_code || pg_catalog.substr(
      v_alphabet,
      (pg_catalog.get_byte(v_bytes, v_index) % 32) + 1,
      1
    );
  end loop;
  return v_code;
end;
$$;

create or replace function public.expire_stale_rooms()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_expired integer;
begin
  update public.rooms
  set status = 'EXPIRED'
  where status not in ('COMPLETED', 'EXPIRED')
    and last_activity_at < pg_catalog.now() - interval '30 minutes';

  get diagnostics v_expired = row_count;
  return v_expired;
end;
$$;

create or replace function public.create_room(
  p_player_id uuid,
  p_game_id text default 'tic-tac-toe'
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_code text;
  v_attempt integer := 0;
begin
  if p_game_id is distinct from 'tic-tac-toe' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_GAME');
  end if;

  perform public.expire_stale_rooms();

  if not exists (select 1 from public.players where id = p_player_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'PLAYER_NOT_FOUND');
  end if;

  select rooms.id
  into v_room_id
  from public.room_players
  join public.rooms on rooms.id = room_players.room_id
  where room_players.player_id = p_player_id
    and rooms.status not in ('COMPLETED', 'EXPIRED')
  order by rooms.created_at desc
  limit 1;

  if v_room_id is not null then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'alreadyInRoom', true,
      'room', public.room_payload(v_room_id)
    );
  end if;

  loop
    v_code := public.generate_room_code();
    v_attempt := v_attempt + 1;

    begin
      insert into public.rooms (code, game_id, host_id, status)
      values (v_code, p_game_id, p_player_id, 'WAITING')
      returning id into v_room_id;

      exit;
    exception
      when unique_violation then
        if v_attempt >= 20 then
          raise exception 'Unable to allocate a unique room code.';
        end if;
    end;
  end loop;

  insert into public.room_players (room_id, player_id, role, connection_status)
  values (v_room_id, p_player_id, 'host', 'offline');

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'alreadyInRoom', false,
    'room', public.room_payload(v_room_id)
  );
end;
$$;

create or replace function public.join_room(
  p_player_id uuid,
  p_code text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
  v_other_room_id uuid;
  v_member_count integer;
begin
  if v_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CODE');
  end if;

  perform public.expire_stale_rooms();

  if not exists (select 1 from public.players where id = p_player_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'PLAYER_NOT_FOUND');
  end if;

  select rooms.id
  into v_other_room_id
  from public.room_players
  join public.rooms on rooms.id = room_players.room_id
  where room_players.player_id = p_player_id
    and rooms.status not in ('COMPLETED', 'EXPIRED')
    and rooms.code <> v_code
  order by rooms.created_at desc
  limit 1;

  if v_other_room_id is not null then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_IN_ANOTHER_ROOM',
      'roomId', v_other_room_id
    );
  end if;

  select *
  into v_room
  from public.rooms
  where code = v_code
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  if v_room.status = 'COMPLETED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_UNAVAILABLE');
  end if;

  if exists (
    select 1
    from public.room_players
    where room_id = v_room.id and player_id = p_player_id
  ) then
    update public.rooms
    set last_activity_at = pg_catalog.now()
    where id = v_room.id;

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'alreadyJoined', true,
      'room', public.room_payload(v_room.id)
    );
  end if;

  if v_room.status = 'PLAYING' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_IN_PROGRESS');
  end if;

  if v_room.status not in ('CREATED', 'WAITING', 'READY') then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_UNAVAILABLE');
  end if;

  select pg_catalog.count(*)
  into v_member_count
  from public.room_players
  where room_id = v_room.id;

  if v_member_count >= v_room.capacity then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_FULL');
  end if;

  insert into public.room_players (room_id, player_id, role, connection_status)
  values (v_room.id, p_player_id, 'player', 'offline');

  update public.rooms
  set
    status = case
      when v_member_count + 1 >= v_room.capacity then 'READY'
      else 'WAITING'
    end,
    last_activity_at = pg_catalog.now()
  where id = v_room.id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'player_joined',
      'roomId', v_room.id,
      'playerId', p_player_id
    ),
    'room_event',
    'room:' || v_room.id::text,
    true
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'alreadyJoined', false,
    'room', public.room_payload(v_room.id)
  );
end;
$$;

create or replace function public.leave_room(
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
  v_room public.rooms%rowtype;
  v_deleted integer;
  v_remaining integer;
  v_new_host uuid;
begin
  select *
  into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', true, 'roomDeleted', true);
  end if;

  delete from public.room_players
  where room_id = p_room_id and player_id = p_player_id;

  get diagnostics v_deleted = row_count;

  if v_deleted = 0 then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'room', public.room_payload(p_room_id)
    );
  end if;

  select pg_catalog.count(*)
  into v_remaining
  from public.room_players
  where room_id = p_room_id;

  if v_remaining = 0 then
    update public.rooms
    set status = 'EXPIRED', last_activity_at = pg_catalog.now()
    where id = p_room_id;
  else
    if v_room.host_id = p_player_id then
      select player_id
      into v_new_host
      from public.room_players
      where room_id = p_room_id
      order by joined_at asc, player_id asc
      limit 1;

      update public.rooms
      set host_id = v_new_host
      where id = p_room_id;

      update public.room_players
      set role = 'host'
      where room_id = p_room_id and player_id = v_new_host;
    end if;

    update public.rooms
    set
      status = case
        when v_room.status = 'PLAYING' then 'COMPLETED'
        when v_room.status = 'READY' then 'WAITING'
        else status
      end,
      last_activity_at = pg_catalog.now()
    where id = p_room_id;
  end if;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'player_left',
      'roomId', p_room_id,
      'playerId', p_player_id,
      'hostId', coalesce(v_new_host, v_room.host_id)
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'room', public.room_payload(p_room_id)
  );
end;
$$;

create or replace function public.start_room(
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
  v_room public.rooms%rowtype;
  v_member_count integer;
begin
  select *
  into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  if v_room.host_id <> p_player_id then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'HOST_ONLY');
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  if v_room.status = 'PLAYING' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_ALREADY_STARTED');
  end if;

  if v_room.status not in ('WAITING', 'READY') then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_READY');
  end if;

  select pg_catalog.count(*)
  into v_member_count
  from public.room_players
  where room_id = p_room_id;

  if v_member_count <> v_room.capacity then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_READY');
  end if;

  update public.rooms
  set status = 'PLAYING', last_activity_at = pg_catalog.now()
  where id = p_room_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'game_started',
      'roomId', p_room_id,
      'status', 'PLAYING'
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'room', public.room_payload(p_room_id)
  );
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

revoke all on function public.room_payload(uuid) from public, anon, authenticated;
revoke all on function public.generate_room_code() from public, anon, authenticated;
revoke all on function public.expire_stale_rooms() from public, anon, authenticated;
revoke all on function public.create_room(uuid, text) from public, anon, authenticated;
revoke all on function public.join_room(uuid, text) from public, anon, authenticated;
revoke all on function public.leave_room(uuid, uuid) from public, anon, authenticated;
revoke all on function public.start_room(uuid, uuid) from public, anon, authenticated;
revoke all on function public.heartbeat_room(uuid, uuid) from public, anon, authenticated;

grant execute on function public.room_payload(uuid) to service_role;
grant execute on function public.generate_room_code() to service_role;
grant execute on function public.expire_stale_rooms() to service_role;
grant execute on function public.create_room(uuid, text) to service_role;
grant execute on function public.join_room(uuid, text) to service_role;
grant execute on function public.leave_room(uuid, uuid) to service_role;
grant execute on function public.start_room(uuid, uuid) to service_role;
grant execute on function public.heartbeat_room(uuid, uuid) to service_role;

commit;
