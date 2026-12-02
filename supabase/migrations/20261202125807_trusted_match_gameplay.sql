-- Authoritative Tic-Tac-Toe match creation and move validation.
--
-- Browsers remain read-only for matches/results. All mutations are performed by
-- service-role-only functions called from the trusted room-operations function.

begin;

create or replace function public.tic_tac_toe_winning_mark(p_board jsonb)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select winning.mark
  from (
    values
      (0, 1, 2),
      (3, 4, 5),
      (6, 7, 8),
      (0, 3, 6),
      (1, 4, 7),
      (2, 5, 8),
      (0, 4, 8),
      (2, 4, 6)
  ) as lines(a, b, c)
  cross join lateral (
    select p_board -> lines.a #>> '{}' as mark
  ) as first_cell
  cross join lateral (
    select first_cell.mark
    where first_cell.mark in ('X', 'O')
      and (p_board -> lines.b #>> '{}') = first_cell.mark
      and (p_board -> lines.c #>> '{}') = first_cell.mark
  ) as winning
  limit 1;
$$;

create or replace function public.match_payload(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id', matches.id,
    'roomId', matches.room_id,
    'gameId', matches.game_id,
    'playerXId', matches.player_x_id,
    'playerOId', matches.player_o_id,
    'status', matches.status,
    'board', matches.board,
    'currentTurn', matches.current_turn,
    'stateVersion', matches.state_version,
    'winnerId', matches.winner_id,
    'startedAt', matches.started_at,
    'endedAt', matches.ended_at
  )
  from public.matches
  where matches.id = p_match_id;
$$;

create or replace function public.create_match_for_room(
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
      'tic-tac-toe',
      p_player_id,
      v_player_o_id,
      'ACTIVE',
      '[null,null,null,null,null,null,null,null,null]'::jsonb,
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
begin
  return public.create_match_for_room(p_room_id, p_player_id);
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

revoke all on function public.tic_tac_toe_winning_mark(jsonb)
  from public, anon, authenticated;
revoke all on function public.match_payload(uuid)
  from public, anon, authenticated;
revoke all on function public.create_match_for_room(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.start_room(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.make_match_move(uuid, uuid, integer, integer)
  from public, anon, authenticated;
revoke all on function public.leave_room(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.tic_tac_toe_winning_mark(jsonb)
  to service_role;
grant execute on function public.match_payload(uuid)
  to service_role;
grant execute on function public.create_match_for_room(uuid, uuid)
  to service_role;
grant execute on function public.start_room(uuid, uuid)
  to service_role;
grant execute on function public.make_match_move(uuid, uuid, integer, integer)
  to service_role;
grant execute on function public.leave_room(uuid, uuid)
  to service_role;

commit;
