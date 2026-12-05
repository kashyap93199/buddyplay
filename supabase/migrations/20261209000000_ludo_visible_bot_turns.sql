-- BuddyPlay Ludo: bot turns are visible. One bot action (roll or move) per call.
--
-- Why: ludo_run_bots played every bot turn inside the caller's transaction, so the table jumped
-- straight to the next human turn. Humans never saw a bot roll or a bot move, and a bot with no
-- legal move just passed. It looked as if the bots did not play.
--
-- Fix (database only; the callers stay the same):
--   * ludo_run_bots no longer plays anything. If the seat that is up is a bot, its turn is marked
--     due now (turn_deadline = now()). Every existing caller (start, human action, takeover) keeps
--     the same call.
--   * ludo_bot_turn_once plays exactly one bot action: a roll, or a move with the bot's choice.
--   * ludo_bot_step is the service entry point. A seated human sends it (room-operations
--     'ludo-bot-step'). The state version is checked, so two clients cannot both play one step.
--   * ludo_timeout_action plays one bot action when the due seat is a bot. The scheduler is the
--     fallback when nobody is watching the table. Human timeouts are unchanged.
--   * Engine rules come from ludo_apply and ludo_bot_token (unchanged). Commit uses ludo_commit_board.

-- ---------------------------------------------------------------------------
-- One bot action for the seat that is up. Caller holds the room and match locks.
-- ---------------------------------------------------------------------------
create or replace function public.ludo_bot_turn_once(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_m public.matches%rowtype;
  v_r jsonb;
  v_token integer;
begin
  select * into v_m from public.matches where id = p_match_id;
  if not found or v_m.game_id <> 'ludo' or v_m.status <> 'ACTIVE' or (v_m.board ->> 'status') <> 'IN_PROGRESS' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_ACTIVE');
  end if;
  if not exists (
    select 1
    from public.match_seats as s
    where s.match_id = p_match_id and s.color = (v_m.board ->> 'turn') and s.seat_kind = 'BOT'
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_BOT_TURN');
  end if;

  if (v_m.board ->> 'phase') = 'ROLL' then
    v_r := public.ludo_apply(
      v_m.board,
      '{"type":"roll"}'::jsonb,
      1 + floor(pg_catalog.random() * 6)::integer
    );
  else
    v_token := public.ludo_bot_token(v_m.board);
    if v_token is null then
      return pg_catalog.jsonb_build_object('ok', false, 'code', 'ILLEGAL_TOKEN');
    end if;
    v_r := public.ludo_apply(v_m.board, pg_catalog.jsonb_build_object('type', 'move', 'token', v_token), null);
  end if;
  if not (v_r ->> 'ok')::boolean then
    raise exception 'LUDO_BOT_FAILED % %', p_match_id, (v_r ->> 'reason');
  end if;

  perform public.ludo_commit_board(p_match_id, v_r -> 'board', v_m.state_version);

  -- If the next seat is a bot too, its turn is due now. The next step runs on the next call.
  select * into v_m from public.matches where id = p_match_id;
  if v_m.status = 'ACTIVE' and exists (
    select 1
    from public.match_seats as s
    where s.match_id = p_match_id and s.color = (v_m.board ->> 'turn') and s.seat_kind = 'BOT'
  ) then
    update public.matches set turn_deadline = pg_catalog.now() where id = p_match_id;
  end if;

  return pg_catalog.jsonb_build_object('ok', true);
end;
$function$;

-- ---------------------------------------------------------------------------
-- Marks a bot turn due. It no longer plays bots inside the caller's transaction.
-- Caller holds the match lock (callers commit first, then call this).
-- ---------------------------------------------------------------------------
create or replace function public.ludo_run_bots(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  update public.matches as m
  set turn_deadline = pg_catalog.now()
  where m.id = p_match_id
    and m.status = 'ACTIVE'
    and (m.board ->> 'status') = 'IN_PROGRESS'
    and exists (
      select 1
      from public.match_seats as s
      where s.match_id = m.id and s.color = (m.board ->> 'turn') and s.seat_kind = 'BOT'
    );
end;
$function$;

-- ---------------------------------------------------------------------------
-- Service entry point: one bot action, sent by a seated human who is watching the table.
-- ---------------------------------------------------------------------------
create or replace function public.ludo_bot_step(
  p_match_id uuid,
  p_player_id uuid,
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
  v_r jsonb;
begin
  if p_expected_version is null or p_expected_version < 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_VERSION');
  end if;

  -- Same lock order as ludo_match_action: room first, then match.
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

  -- Only a seated human can drive the table.
  if not exists (
    select 1
    from public.match_seats as s
    where s.match_id = p_match_id and s.player_id = p_player_id and s.seat_kind = 'HUMAN'
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_PARTICIPANT');
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  -- Presence: the player is watching, so refresh last_seen_at.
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

  v_r := public.ludo_bot_turn_once(p_match_id);
  if not (v_r ->> 'ok')::boolean then
    return v_r;
  end if;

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
-- Timeout: the 15 second deadline ran out (or a bot turn is due). A bot seat plays one action.
-- A human seat gets the same auto roll and move as before.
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

  if exists (
    select 1
    from public.match_seats as s
    where s.match_id = p_match_id and s.color = (v_match.board ->> 'turn') and s.seat_kind = 'BOT'
  ) then
    v_r := public.ludo_bot_turn_once(p_match_id);
    if not (v_r ->> 'ok')::boolean then
      return v_r;
    end if;
    return pg_catalog.jsonb_build_object('ok', true, 'timed_out', true, 'bot', true);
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

revoke all on function public.ludo_bot_turn_once(uuid) from public, anon, authenticated;
revoke all on function public.ludo_bot_step(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.ludo_bot_step(uuid, uuid, integer) to service_role;
