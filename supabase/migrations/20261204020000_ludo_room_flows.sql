-- Ludo room flows (phase 3). Service path only.
--   * A Ludo room holds up to 4 seats. Other games keep 2.
--   * Start: host only, at least 2 humans. The host may fill empty seats with bots.
--   * Takeover: host only, only for a human seat whose player has not sent a heartbeat for 45 seconds.
--     Permanent: the seat stays a bot for the rest of the match.
--   * Host recovery is the existing recover_stale_room_host (earliest-joined active human).
--   * Game end: each human gets a match_results row. WIN for rank 1, LOSS otherwise.
--     score = tokens that reached home. Room becomes COMPLETED.

create or replace function public.ludo_match_payload(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select pg_catalog.jsonb_build_object(
    'matchId', m.id,
    'roomId', m.room_id,
    'status', m.status,
    'stateVersion', m.state_version,
    'turnDeadline', m.turn_deadline,
    'board', m.board,
    'seats', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'color', s.color,
          'kind', s.seat_kind,
          'playerId', s.player_id,
          'tookOverFrom', s.took_over_from,
          'rank', s.rank
        )
        order by pg_catalog.array_position(array['red', 'green', 'yellow', 'blue']::text[], s.color)
      )
      from public.match_seats as s
      where s.match_id = m.id
    ), '[]'::jsonb)
  )
  from public.matches as m
  where m.id = p_match_id;
$function$;

-- Same finish handling as before, plus: room COMPLETED, match_results for humans, game_ended event.
create or replace function public.ludo_commit_board(p_match_id uuid, p_board jsonb, p_version integer)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_pl jsonb;
  v_room_id uuid;
  v_winner uuid;
begin
  if (p_board ->> 'status') = 'FINISHED' then
    for v_pl in select value from pg_catalog.jsonb_array_elements(p_board -> 'players') loop
      update public.match_seats
        set rank = (v_pl ->> 'rank')::smallint
        where match_id = p_match_id and color = (v_pl ->> 'color');
    end loop;

    select ms.player_id
    into v_winner
    from public.match_seats as ms
    where ms.match_id = p_match_id and ms.rank = 1;

    update public.matches
      set board = p_board,
          state_version = p_version + 1,
          status = 'COMPLETED',
          current_turn = null,
          turn_deadline = null,
          ended_at = pg_catalog.now(),
          winner_id = v_winner
      where id = p_match_id
      returning room_id into v_room_id;

    insert into public.match_results (match_id, player_id, result, score)
    select
      p_match_id,
      s.player_id,
      case when s.rank = 1 then 'WIN' else 'LOSS' end,
      (
        select pg_catalog.count(*)::integer
        from pg_catalog.jsonb_array_elements(p_board -> 'players') as pl(v),
             pg_catalog.jsonb_array_elements(pl.v -> 'tokens') as t(v)
        where (pl.v ->> 'color') = s.color
          and (t.v #>> '{}') = '56'
      )
    from public.match_seats as s
    where s.match_id = p_match_id and s.seat_kind = 'HUMAN';

    update public.rooms
      set status = 'COMPLETED', last_activity_at = pg_catalog.now()
      where id = v_room_id;

    perform realtime.send(
      pg_catalog.jsonb_build_object(
        'type', 'game_ended',
        'roomId', v_room_id,
        'matchId', p_match_id,
        'stateVersion', p_version + 1,
        'winnerId', v_winner,
        'draw', false
      ),
      'room_event',
      'room:' || v_room_id::text,
      true
    );
  else
    update public.matches
      set board = p_board,
          state_version = p_version + 1,
          turn_deadline = pg_catalog.now() + interval '15 seconds'
      where id = p_match_id;
  end if;
end;
$function$;

-- Creates a Ludo room with 4 seats. The host is the first human seat.
create or replace function public.create_ludo_room(p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_room_id uuid;
  v_code text;
  v_attempt integer := 0;
begin
  if not exists (select 1 from public.games where games.id = 'ludo' and games.enabled) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_GAME');
  end if;

  perform public.expire_stale_rooms();

  if not exists (select 1 from public.players where id = p_player_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'PLAYER_NOT_FOUND');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('room-membership:' || p_player_id::text, 0)
  );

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
      insert into public.rooms (code, game_id, host_id, status, capacity)
      values (v_code, 'ludo', p_player_id, 'WAITING', 4)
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
$function$;

-- Host starts a Ludo match. Seats are the joined humans in join order, then bots if p_fill_bots.
create or replace function public.start_ludo_room(p_room_id uuid, p_player_id uuid, p_fill_bots boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_room public.rooms%rowtype;
  v_humans uuid[];
  v_n integer;
  v_colors text[];
  v_all text[] := array['red', 'green', 'yellow', 'blue'];
  v_match_id uuid;
  v_i integer;
  v_version integer;
begin
  if p_fill_bots is null then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  end if;

  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;
  if v_room.host_id <> p_player_id then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'HOST_ONLY');
  end if;
  if v_room.game_id <> 'ludo' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_AVAILABLE');
  end if;
  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;
  if v_room.status = 'PLAYING' and v_room.current_match_id is not null then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'alreadyStarted', true,
      'room', public.room_payload(p_room_id),
      'match', public.ludo_match_payload(v_room.current_match_id)
    );
  end if;
  if v_room.status not in ('WAITING', 'READY') then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_READY');
  end if;

  select pg_catalog.array_agg(rp.player_id order by rp.joined_at, rp.player_id)
  into v_humans
  from public.room_players as rp
  where rp.room_id = p_room_id;

  v_n := coalesce(pg_catalog.cardinality(v_humans), 0);
  if v_n < 2 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_ENOUGH_PLAYERS');
  end if;

  if p_fill_bots then
    v_colors := v_all[1:v_room.capacity];
  else
    v_colors := v_all[1:v_n];
  end if;

  insert into public.matches (room_id, game_id, status, board, state_version, started_at, turn_deadline)
  values (
    p_room_id,
    'ludo',
    'ACTIVE',
    public.ludo_initial_board(v_colors),
    0,
    pg_catalog.now(),
    pg_catalog.now() + interval '15 seconds'
  )
  returning id into v_match_id;

  for v_i in 1..pg_catalog.cardinality(v_colors) loop
    if v_i <= v_n then
      insert into public.match_seats (match_id, color, seat_kind, player_id)
      values (v_match_id, v_colors[v_i], 'HUMAN', v_humans[v_i]);
    else
      insert into public.match_seats (match_id, color, seat_kind, player_id)
      values (v_match_id, v_colors[v_i], 'BOT', null);
    end if;
  end loop;

  update public.rooms
    set status = 'PLAYING',
        current_match_id = v_match_id,
        last_activity_at = pg_catalog.now()
    where id = p_room_id;

  perform public.ludo_run_bots(v_match_id);

  select matches.state_version into v_version
  from public.matches
  where matches.id = v_match_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'game_started',
      'roomId', p_room_id,
      'matchId', v_match_id,
      'gameId', 'ludo',
      'stateVersion', v_version
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'alreadyStarted', false,
    'room', public.room_payload(p_room_id),
    'match', public.ludo_match_payload(v_match_id)
  );
end;
$function$;

-- Host takes over a disconnected human seat. Permanent: the old player cannot play this seat again.
create or replace function public.ludo_takeover_seat(p_room_id uuid, p_host_id uuid, p_color text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_room public.rooms%rowtype;
  v_match public.matches%rowtype;
  v_seat public.match_seats%rowtype;
  v_last_seen timestamptz;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;
  if v_room.host_id <> p_host_id then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'HOST_ONLY');
  end if;
  if v_room.status <> 'PLAYING' or v_room.current_match_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_ACTIVE');
  end if;

  select * into v_match from public.matches where id = v_room.current_match_id for update;
  if not found or v_match.game_id <> 'ludo' or v_match.status <> 'ACTIVE' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_ACTIVE');
  end if;

  select * into v_seat
  from public.match_seats
  where match_id = v_match.id and color = p_color
  for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'SEAT_NOT_FOUND');
  end if;
  if v_seat.seat_kind <> 'HUMAN' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'SEAT_NOT_HUMAN');
  end if;
  if v_seat.player_id = p_host_id then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'CANNOT_TAKE_OWN_SEAT');
  end if;

  select players.last_seen_at into v_last_seen
  from public.players
  where players.id = v_seat.player_id;
  if v_last_seen is null or v_last_seen >= pg_catalog.now() - interval '45 seconds' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'SEAT_NOT_DISCONNECTED');
  end if;

  update public.match_seats
    set seat_kind = 'BOT',
        took_over_from = v_seat.player_id,
        player_id = null
    where match_id = v_match.id and color = p_color;

  update public.rooms
    set last_activity_at = pg_catalog.now()
    where id = p_room_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'seat_taken_over',
      'roomId', p_room_id,
      'matchId', v_match.id,
      'color', p_color,
      'previousPlayerId', v_seat.player_id,
      'byHostId', p_host_id
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );

  -- If the seat was up, the bot plays now.
  perform public.ludo_run_bots(v_match.id);

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'match', public.ludo_match_payload(v_match.id)
  );
end;
$function$;

revoke all on function public.ludo_match_payload(uuid) from public, anon, authenticated;
revoke all on function public.create_ludo_room(uuid) from public, anon, authenticated;
revoke all on function public.start_ludo_room(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.ludo_takeover_seat(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ludo_match_payload(uuid) to service_role;
grant execute on function public.create_ludo_room(uuid) to service_role;
grant execute on function public.start_ludo_room(uuid, uuid, boolean) to service_role;
grant execute on function public.ludo_takeover_seat(uuid, uuid, text) to service_role;
