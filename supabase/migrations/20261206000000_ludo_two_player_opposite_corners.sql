-- BuddyPlay Ludo: 2-player games sit on opposite corners.
--
-- Why: the spec says 2-player games use opposite corners (red and yellow). start_ludo_room
-- took the first N colours (red, green), which are adjacent corners. The fix is one helper that
-- defines the seats for each player count, used by start_ludo_room. The engine uses the same
-- layout (src/games/ludo/engine.ts, seatColorsFor).
--
-- Only start_ludo_room changes (create or replace copy of 20261204020000_ludo_room_flows, with the
-- colour lines replaced). Earlier migrations are not edited. Apply after 20261205000000.
--   2 players -> red, yellow (opposite)
--   3 players -> red, green, yellow
--   4 players -> red, green, yellow, blue

create or replace function public.ludo_seat_colors(p_count integer)
returns text[]
language plpgsql
immutable
set search_path to ''
as $function$
begin
  case p_count
    when 2 then return array['red', 'yellow'];
    when 3 then return array['red', 'green', 'yellow'];
    when 4 then return array['red', 'green', 'yellow', 'blue'];
    else raise exception 'Ludo needs 2 to 4 players.';
  end case;
end;
$function$;

revoke all on function public.ludo_seat_colors(integer) from public, anon, authenticated;
grant execute on function public.ludo_seat_colors(integer) to service_role;

-- ===== start_ludo_room (copied from 20261204020000_ludo_room_flows; colour lines changed) =====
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
    v_colors := public.ludo_seat_colors(v_room.capacity);
  else
    v_colors := public.ludo_seat_colors(v_n);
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

revoke all on function public.start_ludo_room(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.start_ludo_room(uuid, uuid, boolean) to service_role;
