-- Ludo match actions (phase 2, service path only).
--   * Dice are rolled on the server with random(). The client never sends a die.
--   * Bot turns run inside the same transaction until a human turn or the game ends.
--   * Every human action and every timeout sets a 15 second turn_deadline.
--   * ludo_process_due_timeouts() is the entry point for the pg_cron scheduler.
--   * Rules come from ludo_apply (20261203155244). These functions only lock, check, and commit.

-- ---------------------------------------------------------------------------
-- Commit a new board. Caller must already hold the match row lock.
-- ---------------------------------------------------------------------------
create or replace function public.ludo_commit_board(p_match_id uuid, p_board jsonb, p_version integer)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_pl jsonb;
begin
  if (p_board ->> 'status') = 'FINISHED' then
    for v_pl in select value from pg_catalog.jsonb_array_elements(p_board -> 'players') loop
      update public.match_seats
        set rank = (v_pl ->> 'rank')::smallint
        where match_id = p_match_id and color = (v_pl ->> 'color');
    end loop;

    update public.matches
      set board = p_board,
          state_version = p_version + 1,
          status = 'COMPLETED',
          current_turn = null,
          turn_deadline = null,
          ended_at = pg_catalog.now(),
          winner_id = (
            select ms.player_id
            from public.match_seats as ms
            where ms.match_id = p_match_id and ms.rank = 1
          )
      where id = p_match_id;
  else
    update public.matches
      set board = p_board,
          state_version = p_version + 1,
          turn_deadline = pg_catalog.now() + interval '15 seconds'
      where id = p_match_id;
  end if;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Play bot turns until a human seat is up or the game ends. Caller holds the lock.
-- ---------------------------------------------------------------------------
create or replace function public.ludo_run_bots(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_m public.matches%rowtype;
  v_seat public.match_seats%rowtype;
  v_r jsonb;
  v_i integer := 0;
begin
  loop
    select * into v_m from public.matches where id = p_match_id;
    exit when v_m.status <> 'ACTIVE' or (v_m.board ->> 'status') <> 'IN_PROGRESS';

    select * into v_seat
    from public.match_seats
    where match_id = p_match_id and color = (v_m.board ->> 'turn');
    exit when not found or v_seat.seat_kind <> 'BOT';

    v_i := v_i + 1;
    if v_i > 500 then
      raise exception 'LUDO_BOT_LOOP match %', p_match_id;
    end if;

    v_r := public.ludo_apply(
      v_m.board,
      '{"type":"auto"}'::jsonb,
      1 + floor(pg_catalog.random() * 6)::integer
    );
    if not (v_r ->> 'ok')::boolean then
      raise exception 'LUDO_BOT_FAILED % %', p_match_id, (v_r ->> 'reason');
    end if;

    perform public.ludo_commit_board(p_match_id, v_r -> 'board', v_m.state_version);
  end loop;
end;
$function$;

-- ---------------------------------------------------------------------------
-- A human roll or move. Returns a Ludo payload, never the Ludo board as a generic match payload.
-- ---------------------------------------------------------------------------
create or replace function public.ludo_match_action(
  p_match_id uuid,
  p_player_id uuid,
  p_action jsonb,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_room_id uuid;
  v_room public.rooms%rowtype;
  v_match public.matches%rowtype;
  v_seat public.match_seats%rowtype;
  v_type text;
  v_r jsonb;
begin
  if p_expected_version is null or p_expected_version < 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_VERSION');
  end if;
  if p_action is null or pg_catalog.jsonb_typeof(p_action) <> 'object' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_ACTION');
  end if;
  v_type := p_action ->> 'type';
  if v_type not in ('roll', 'move') then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_ACTION');
  end if;
  if v_type = 'move' and (
    pg_catalog.jsonb_typeof(p_action -> 'token') is distinct from 'number'
    or (p_action ->> 'token') !~ '^[0-3]$'
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_TOKEN');
  end if;

  -- Same lock order as make_match_action: room first, then match.
  select matches.room_id into v_room_id
  from public.matches
  where matches.id = p_match_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select * into v_room from public.rooms where id = v_room_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;
  if v_match.game_id <> 'ludo' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_AVAILABLE');
  end if;

  select * into v_seat
  from public.match_seats
  where match_id = p_match_id and player_id = p_player_id and seat_kind = 'HUMAN';
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_PARTICIPANT');
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  -- Presence: a seated human who sends an action is connected. Refresh last_seen_at
  -- so the 45-second takeover guard sees them online. Scheduler timeouts never reach
  -- this function, so an auto-played seat does not make a disconnected player look online.
  update public.players
  set last_seen_at = pg_catalog.now()
  where id = p_player_id;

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
      'state_version', v_match.state_version
    );
  end if;
  if (v_match.board ->> 'turn') <> v_seat.color then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_YOUR_TURN');
  end if;

  v_r := public.ludo_apply(
    v_match.board,
    p_action,
    case when v_type = 'roll' then 1 + floor(pg_catalog.random() * 6)::integer else null end
  );
  if not (v_r ->> 'ok')::boolean then
    return pg_catalog.jsonb_build_object('ok', false, 'code', coalesce(v_r ->> 'reason', 'INVALID_ACTION'));
  end if;

  perform public.ludo_commit_board(p_match_id, v_r -> 'board', v_match.state_version);
  perform public.ludo_run_bots(p_match_id);

  select * into v_match from public.matches where id = p_match_id;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'state_version', v_match.state_version,
    'status', v_match.status,
    'turn_deadline', v_match.turn_deadline,
    'board', v_match.board
  );
end;
$function$;

-- ---------------------------------------------------------------------------
-- Timeout: the 15 second deadline ran out. Auto roll and auto move for the seat that is up.
-- Returns NOT_DUE when the deadline has not passed, and BUSY when another worker holds the room.
-- ---------------------------------------------------------------------------
create or replace function public.ludo_timeout_action(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_room_id uuid;
  v_room public.rooms%rowtype;
  v_match public.matches%rowtype;
  v_r jsonb;
begin
  select matches.room_id into v_room_id
  from public.matches
  where matches.id = p_match_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select * into v_room from public.rooms where id = v_room_id for update skip locked;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'BUSY');
  end if;

  select * into v_match from public.matches where id = p_match_id for update skip locked;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'BUSY');
  end if;

  if v_match.game_id <> 'ludo' or v_match.status <> 'ACTIVE' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_ACTIVE');
  end if;
  if v_match.turn_deadline is null or v_match.turn_deadline > pg_catalog.now() then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_DUE');
  end if;

  v_r := public.ludo_apply(
    v_match.board,
    '{"type":"auto"}'::jsonb,
    1 + floor(pg_catalog.random() * 6)::integer
  );
  if not (v_r ->> 'ok')::boolean then
    raise exception 'LUDO_TIMEOUT_FAILED % %', p_match_id, (v_r ->> 'reason');
  end if;

  perform public.ludo_commit_board(p_match_id, v_r -> 'board', v_match.state_version);
  perform public.ludo_run_bots(p_match_id);

  return pg_catalog.jsonb_build_object('ok', true, 'timed_out', true);
end;
$function$;

-- ---------------------------------------------------------------------------
-- Scheduler entry point (pg_cron). Processes at most 50 due matches per run.
-- ---------------------------------------------------------------------------
create or replace function public.ludo_process_due_timeouts()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_n integer := 0;
begin
  for v_id in
    select m.id
    from public.matches as m
    where m.game_id = 'ludo'
      and m.status = 'ACTIVE'
      and m.turn_deadline <= pg_catalog.now()
    order by m.turn_deadline
    limit 50
  loop
    if (public.ludo_timeout_action(v_id) ->> 'ok')::boolean then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$function$;

revoke all on function public.ludo_commit_board(uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function public.ludo_run_bots(uuid) from public, anon, authenticated;
revoke all on function public.ludo_match_action(uuid, uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function public.ludo_timeout_action(uuid) from public, anon, authenticated;
revoke all on function public.ludo_process_due_timeouts() from public, anon, authenticated;
grant execute on function public.ludo_match_action(uuid, uuid, jsonb, integer) to service_role;
grant execute on function public.ludo_timeout_action(uuid) to service_role;
grant execute on function public.ludo_process_due_timeouts() to service_role;
