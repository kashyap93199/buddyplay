-- Stone Paper Scissors picks are hidden and do not depend on the board, so a
-- second player's valid pick in the same round must not be rejected as STALE_STATE
-- just because the first pick bumped state_version. Duplicate picks are still refused
-- by ALREADY_CHOSEN in sps_choose, and the match row lock serialises both picks.
-- All other games keep the version check unchanged.
--
-- This is a new migration (not an edit of 20261203134131) so applied history is unchanged.
-- Body is the make_match_action definition from 20261203134131 with one changed line.

create or replace function public.make_match_action(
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
  v_cell integer;
begin
  if p_expected_version is null or p_expected_version < 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_VERSION');
  end if;
  if p_action is null or pg_catalog.jsonb_typeof(p_action) <> 'object' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CELL');
  end if;

  -- Same lock order as the existing move functions: room first, then match.
  select matches.room_id into v_room_id
  from public.matches
  where matches.id = p_match_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select * into v_room
  from public.rooms
  where id = v_room_id
  for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  if p_player_id not in (v_match.player_x_id, v_match.player_o_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_PARTICIPANT');
  end if;
  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;
  if v_match.status = 'COMPLETED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_OVER');
  end if;
  if v_match.status <> 'ACTIVE' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_ACTIVE');
  end if;
  if v_match.game_id <> 'stone-paper-scissors' and v_match.state_version <> p_expected_version then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'STALE_STATE',
      'match', public.match_payload(v_match.id)
    );
  end if;

  if v_match.game_id = 'stone-paper-scissors' then
    return public.sps_choose(v_match, p_player_id, p_action ->> 'choice', p_expected_version);
  end if;

  -- Every other game takes a "cell" number.
  if pg_catalog.jsonb_typeof(p_action -> 'cell') is distinct from 'number'
    or (p_action ->> 'cell') !~ '^-?[0-9]{1,3}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CELL');
  end if;
  v_cell := (p_action ->> 'cell')::integer;

  case v_match.game_id
    when 'tic-tac-toe' then
      return public.make_match_move(p_match_id, p_player_id, v_cell, p_expected_version);
    when 'connect-four' then
      return public.make_connect_four_move(p_match_id, p_player_id, v_cell, p_expected_version);
    when 'memory-match' then
      return public.memory_match_move(v_match, p_player_id, v_cell, p_expected_version);
    when 'dots-and-boxes' then
      return public.dots_move(v_match, p_player_id, v_cell, p_expected_version);
    else
      return pg_catalog.jsonb_build_object('ok', false, 'code', 'GAME_NOT_AVAILABLE');
  end case;
end;
$function$;

grant execute on function public.make_match_action(uuid, uuid, jsonb, integer) to service_role;
