-- Security and correctness hardening after the full review (2026-12-05).
--
-- 1. Generic start and rematch must not run for Ludo. Ludo has its own room flow
--    (start_ludo_room). Without this guard a generic start on a Ludo room fails inside
--    an INSERT (matches.board is NULL for Ludo) and the caller gets a 500 error.
--    The functions now return GAME_NOT_AVAILABLE instead.
-- 2. Internal helpers are not part of the browser API. Remove EXECUTE from the
--    browser roles. Server-side functions run as the owner, so they keep working.
-- 3. Index the foreign-key columns that RLS policies and the match/room lookups use.

-- 1a. Generic start.
create or replace function public.create_match_for_room(p_room_id uuid, p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms%rowtype;
  v_player_o_id uuid;
  v_match_id uuid;
begin
  select *
  into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  -- Ludo rooms start through start_ludo_room only.
  if v_room.game_id = 'ludo' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_AVAILABLE');
  end if;

  if v_room.host_id <> p_player_id then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'HOST_ONLY');
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  if v_room.status = 'PLAYING' and v_room.current_match_id is not null then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'alreadyStarted', true,
      'room', public.room_payload(v_room.id),
      'match', public.match_payload(v_room.current_match_id)
    );
  end if;

  if v_room.status not in ('WAITING', 'READY') then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_READY');
  end if;

  select room_players.player_id
  into v_player_o_id
  from public.room_players
  where room_players.room_id = p_room_id
    and room_players.player_id <> p_player_id
  order by room_players.joined_at asc, room_players.player_id asc
  limit 1;

  if v_player_o_id is null or (
    select pg_catalog.count(*)
    from public.room_players
    where room_id = p_room_id
  ) <> v_room.capacity then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_READY');
  end if;

  begin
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
      p_room_id,
      v_room.game_id,
      p_player_id,
      v_player_o_id,
      'ACTIVE',
      public.initial_board_for_game(v_room.game_id),
      p_player_id,
      0
    )
    returning id into v_match_id;
  exception
    when unique_violation then
      select id
      into v_match_id
      from public.matches
      where room_id = p_room_id and status = 'ACTIVE'
      limit 1;

      return pg_catalog.jsonb_build_object(
        'ok', true,
        'alreadyStarted', true,
        'room', public.room_payload(p_room_id),
        'match', public.match_payload(v_match_id)
      );
  end;

  update public.rooms
  set
    status = 'PLAYING',
    current_match_id = v_match_id,
    last_activity_at = pg_catalog.now()
  where id = p_room_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'game_started',
      'roomId', p_room_id,
      'matchId', v_match_id,
      'playerXId', p_player_id,
      'playerOId', v_player_o_id,
      'stateVersion', 0
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'alreadyStarted', false,
    'room', public.room_payload(p_room_id),
    'match', public.match_payload(v_match_id)
  );
end;
$$;

-- 1b. Rematch request.
create or replace function public.request_match_rematch(p_match_id uuid, p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_room_id uuid;
  v_room public.rooms%rowtype;
  v_requester_id uuid;
  v_player_x_id uuid;
begin
  -- Lock order is always room, then match.
  select matches.room_id
  into v_room_id
  from public.matches
  where matches.id = p_match_id;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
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

  -- Ludo has its own room flow. The generic rematch does not apply to it.
  if v_room.game_id = 'ludo' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_AVAILABLE');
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

-- 1c. Rematch accept.
create or replace function public.accept_match_rematch(p_match_id uuid, p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_room_id uuid;
  v_room public.rooms%rowtype;
  v_request public.match_rematch_requests%rowtype;
  v_new_match_id uuid;
  v_player_x_id uuid;
  v_player_o_id uuid;
begin
  -- Lock order is always room, then match.
  select matches.room_id
  into v_room_id
  from public.matches
  where matches.id = p_match_id;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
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

  -- Ludo has its own room flow. The generic rematch does not apply to it.
  if v_room.game_id = 'ludo' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_AVAILABLE');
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
    v_room.game_id,
    v_player_x_id,
    v_player_o_id,
    'ACTIVE',
    public.initial_board_for_game(v_room.game_id),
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

-- 2. Internal helpers: no browser-role EXECUTE. The frontend never calls them.
revoke all on function public.dots_box_sides(integer) from public, anon, authenticated;
revoke all on function public.dots_boxes_for_line(integer) from public, anon, authenticated;
revoke all on function public.is_valid_dots_board(jsonb) from public, anon, authenticated;
revoke all on function public.is_valid_ludo_board(jsonb) from public, anon, authenticated;
revoke all on function public.is_valid_match_board(text, jsonb) from public, anon, authenticated;
revoke all on function public.is_valid_memory_match_board(jsonb) from public, anon, authenticated;
revoke all on function public.is_valid_sps_board(jsonb) from public, anon, authenticated;

-- 3. Indexes for foreign keys used by RLS policies and room/match lookups.
create index if not exists rooms_current_match_id_idx on public.rooms (current_match_id);
create index if not exists rooms_game_id_idx on public.rooms (game_id);
create index if not exists rooms_host_id_idx on public.rooms (host_id);
create index if not exists matches_current_turn_idx on public.matches (current_turn);
create index if not exists matches_game_id_idx on public.matches (game_id);
create index if not exists matches_player_o_id_idx on public.matches (player_o_id);
create index if not exists matches_player_x_id_idx on public.matches (player_x_id);
create index if not exists matches_winner_id_idx on public.matches (winner_id);
create index if not exists match_rematch_requests_requester_id_idx on public.match_rematch_requests (requester_id);
create index if not exists room_game_switch_requests_from_game_id_idx on public.room_game_switch_requests (from_game_id);
create index if not exists room_game_switch_requests_requested_by_idx on public.room_game_switch_requests (requested_by);
create index if not exists room_game_switch_requests_to_game_id_idx on public.room_game_switch_requests (to_game_id);
create index if not exists match_seats_player_id_idx on public.match_seats (player_id);
create index if not exists match_seats_took_over_from_idx on public.match_seats (took_over_from);
