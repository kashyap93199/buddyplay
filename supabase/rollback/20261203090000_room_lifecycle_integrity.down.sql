-- ROLLBACK for 20261203090000_room_lifecycle_integrity.sql.
-- Restores the function definitions that were live before the migration, copied from
-- the earlier migration files. It is intentionally the pre-fix behavior. The audit table
-- is kept as evidence. Matches abandoned by the legacy repair are NOT restored.
begin;

drop trigger if exists rooms_guard_active_match_on_expire on public.rooms;
drop trigger if exists matches_guard_expired_room_on_activate on public.matches;
drop function if exists public.room_guard_active_match_on_expire();
drop function if exists public.match_guard_expired_room_on_activate();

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
    return pg_catalog.jsonb_build_object('ok', true, 'room', null);
  end if;

  delete from public.room_players
  where room_id = p_room_id and player_id = p_player_id;

  get diagnostics v_deleted = row_count;

  if v_deleted = 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_MEMBER');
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

  update public.matches
  set status = 'ABANDONED', ended_at = pg_catalog.now(), current_turn = null
  where room_id = p_room_id and status = 'ACTIVE';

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


create or replace function public.make_match_move(
  p_match_id uuid,
  p_player_id uuid,
  p_cell_index integer,
  p_expected_version integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_mark text;
  v_board jsonb;
  v_winner_mark text;
  v_winner_id uuid;
  v_new_version integer;
  v_is_draw boolean := false;
  v_cell_count integer;
begin
  if p_cell_index is null or p_cell_index < 0 or p_cell_index > 8 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CELL');
  end if;

  if p_expected_version is null or p_expected_version < 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_VERSION');
  end if;

  select *
  into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  if p_player_id not in (v_match.player_x_id, v_match.player_o_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_PARTICIPANT');
  end if;

  if v_match.status = 'COMPLETED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_OVER');
  end if;

  if v_match.status <> 'ACTIVE' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_ACTIVE');
  end if;

  if v_match.state_version <> p_expected_version then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'STALE_STATE',
      'match', public.match_payload(v_match.id)
    );
  end if;

  if v_match.current_turn is distinct from p_player_id then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_YOUR_TURN');
  end if;

  if (v_match.board -> p_cell_index) <> 'null'::jsonb then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'CELL_OCCUPIED');
  end if;

  v_mark := case when p_player_id = v_match.player_x_id then 'X' else 'O' end;
  v_board := pg_catalog.jsonb_set(
    v_match.board,
    array[p_cell_index::text],
    pg_catalog.to_jsonb(v_mark),
    false
  );
  v_winner_mark := public.tic_tac_toe_winning_mark(v_board);
  v_new_version := v_match.state_version + 1;
  v_cell_count := (
    select pg_catalog.count(*)
    from pg_catalog.jsonb_array_elements(v_board)
    where value <> 'null'::jsonb
  );

  if v_winner_mark is not null then
    v_winner_id := p_player_id;
  elsif v_cell_count = 9 then
    v_is_draw := true;
  end if;

  if v_winner_id is not null or v_is_draw then
    update public.matches
    set
      board = v_board,
      current_turn = null,
      state_version = v_new_version,
      status = 'COMPLETED',
      winner_id = v_winner_id,
      ended_at = pg_catalog.now()
    where id = p_match_id;

    insert into public.match_results (match_id, player_id, result, score)
    values
      (
        p_match_id,
        v_match.player_x_id,
        case
          when v_is_draw then 'DRAW'
          when v_winner_id = v_match.player_x_id then 'WIN'
          else 'LOSS'
        end,
        case when v_winner_id = v_match.player_x_id then 1 else 0 end
      ),
      (
        p_match_id,
        v_match.player_o_id,
        case
          when v_is_draw then 'DRAW'
          when v_winner_id = v_match.player_o_id then 'WIN'
          else 'LOSS'
        end,
        case when v_winner_id = v_match.player_o_id then 1 else 0 end
      );

    update public.rooms
    set status = 'COMPLETED', last_activity_at = pg_catalog.now()
    where id = v_match.room_id;

    perform realtime.send(
      pg_catalog.jsonb_build_object(
        'type', 'game_ended',
        'roomId', v_match.room_id,
        'matchId', p_match_id,
        'stateVersion', v_new_version,
        'winnerId', v_winner_id,
        'draw', v_is_draw
      ),
      'room_event',
      'room:' || v_match.room_id::text,
      true
    );
  else
    update public.matches
    set
      board = v_board,
      current_turn = case
        when p_player_id = v_match.player_x_id then v_match.player_o_id
        else v_match.player_x_id
      end,
      state_version = v_new_version
    where id = p_match_id;

    update public.rooms
    set last_activity_at = pg_catalog.now()
    where id = v_match.room_id;

    perform realtime.send(
      pg_catalog.jsonb_build_object(
        'type', 'move_made',
        'roomId', v_match.room_id,
        'matchId', p_match_id,
        'stateVersion', v_new_version,
        'cellIndex', p_cell_index,
        'mark', v_mark,
        'playerId', p_player_id
      ),
      'room_event',
      'room:' || v_match.room_id::text,
      true
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'match', public.match_payload(p_match_id)
  );
end;
$$;


create or replace function public.request_match_rematch(
  p_match_id uuid,
  p_player_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_room public.rooms%rowtype;
  v_requester_id uuid;
  v_player_x_id uuid;
begin
  select *
  into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  if p_player_id not in (v_match.player_x_id, v_match.player_o_id) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'NOT_A_PARTICIPANT'
    );
  end if;

  if v_match.status <> 'COMPLETED' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_match.room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  if v_room.current_match_id is distinct from p_match_id then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  if not exists (
    select 1
    from public.room_players
    where room_id = v_room.id
      and player_id in (v_match.player_x_id, v_match.player_o_id)
    group by room_id
    having pg_catalog.count(*) = 2
  ) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  insert into public.match_rematch_requests (match_id, requester_id)
  values (p_match_id, p_player_id)
  on conflict (match_id) do nothing;

  select requester_id
  into v_requester_id
  from public.match_rematch_requests
  where match_id = p_match_id;

  -- The winner starts as O next round; on a draw, X keeps the first move.
  v_player_x_id := case
    when v_match.winner_id = v_match.player_x_id then v_match.player_o_id
    when v_match.winner_id = v_match.player_o_id then v_match.player_x_id
    else v_match.player_x_id
  end;

  if v_requester_id = p_player_id then
    perform realtime.send(
      pg_catalog.jsonb_build_object(
        'type', 'rematch_requested',
        'roomId', v_room.id,
        'matchId', p_match_id,
        'playerId', p_player_id,
        'nextPlayerXId', v_player_x_id
      ),
      'room_event',
      'room:' || v_room.id::text,
      true
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'rematchRequested', true,
    'requestedBy', v_requester_id,
    'nextPlayerXId', v_player_x_id
  );
end;
$$;


create or replace function public.accept_match_rematch(
  p_match_id uuid,
  p_player_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_room public.rooms%rowtype;
  v_request public.match_rematch_requests%rowtype;
  v_new_match_id uuid;
  v_player_x_id uuid;
  v_player_o_id uuid;
begin
  select *
  into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  if p_player_id not in (v_match.player_x_id, v_match.player_o_id) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'NOT_A_PARTICIPANT'
    );
  end if;

  if v_match.status <> 'COMPLETED' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_match.room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  if v_room.current_match_id is distinct from p_match_id then
    if v_room.current_match_id is not null and v_room.status = 'PLAYING' then
      return pg_catalog.jsonb_build_object(
        'ok', true,
        'alreadyStarted', true,
        'room', public.room_payload(v_room.id),
        'match', public.match_payload(v_room.current_match_id)
      );
    end if;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  if not exists (
    select 1
    from public.room_players
    where room_id = v_room.id
      and player_id in (v_match.player_x_id, v_match.player_o_id)
    group by room_id
    having pg_catalog.count(*) = 2
  ) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  select *
  into v_request
  from public.match_rematch_requests
  where match_id = p_match_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_REQUESTED'
    );
  end if;

  if v_request.requester_id = p_player_id then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_OWN_REQUEST'
    );
  end if;

  if v_request.requester_id not in (v_match.player_x_id, v_match.player_o_id) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  -- The winner starts as O next round; on a draw, X keeps the first move.
  v_player_x_id := case
    when v_match.winner_id = v_match.player_x_id then v_match.player_o_id
    when v_match.winner_id = v_match.player_o_id then v_match.player_x_id
    else v_match.player_x_id
  end;
  v_player_o_id := case
    when v_player_x_id = v_match.player_x_id then v_match.player_o_id
    else v_match.player_x_id
  end;

  insert into public.matches (
    room_id,
    game_id,
    player_x_id,
    player_o_id,
    status,
    board,
    current_turn,
    state_version
  )
  values (
    v_room.id,
    'tic-tac-toe',
    v_player_x_id,
    v_player_o_id,
    'ACTIVE',
    '[null,null,null,null,null,null,null,null,null]'::jsonb,
    v_player_x_id,
    0
  )
  returning id into v_new_match_id;

  delete from public.match_rematch_requests
  where match_id = p_match_id;

  update public.rooms
  set
    status = 'PLAYING',
    current_match_id = v_new_match_id,
    last_activity_at = pg_catalog.now()
  where id = v_room.id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'game_started',
      'roomId', v_room.id,
      'matchId', v_new_match_id,
      'playerXId', v_player_x_id,
      'playerOId', v_player_o_id,
      'stateVersion', 0,
      'rematch', true
    ),
    'room_event',
    'room:' || v_room.id::text,
    true
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'alreadyStarted', false,
    'room', public.room_payload(v_room.id),
    'match', public.match_payload(v_new_match_id)
  );
end;
$$;


commit;
