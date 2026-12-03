-- Three new games: Memory Match (4x4, 8 pairs), Dots & Boxes (4x4 boxes), and
-- Stone Paper Scissors (first to 3 round wins).
--
-- What this adds:
-- - Registry rows in public.games, so rooms can be created for the new games.
-- - Board validation for every game, replacing matches_board_valid.
-- - public.match_secrets: a service-only table for hidden state (the Memory Match
--   deck and Stone Paper Scissors picks that are not yet revealed). No client role
--   can read or write it.
-- - public.make_match_action: one trusted entry point for moves in every game.
--   Tic-tac-toe and Connect Four are routed to their existing move functions, so
--   their behaviour does not change.
--
-- Rules are mirrored from src/games/*/engine.ts. The TypeScript engines are the
-- client-side copy, and these functions are the authority.

-- ---------------------------------------------------------------------------
-- 1. Game registry
-- ---------------------------------------------------------------------------
insert into public.games (id, display_name, enabled)
values
  ('memory-match', 'Memory Match', true),
  ('dots-and-boxes', 'Dots & Boxes', true),
  ('stone-paper-scissors', 'Stone Paper Scissors', true)
on conflict (id) do update set enabled = excluded.enabled;

-- ---------------------------------------------------------------------------
-- 2. Initial public boards
-- ---------------------------------------------------------------------------
create or replace function public.initial_board_for_game(p_game_id text)
returns jsonb
language sql
immutable
set search_path to ''
as $function$
  select case p_game_id
    when 'tic-tac-toe' then '[null,null,null,null,null,null,null,null,null]'::jsonb
    when 'connect-four' then (
      select pg_catalog.jsonb_agg('null'::jsonb) from generate_series(1, 42)
    )
    when 'memory-match' then pg_catalog.jsonb_build_object(
      'matched', (select pg_catalog.jsonb_agg(false) from generate_series(1, 16)),
      'revealed', '[]'::jsonb,
      'symbols', (select pg_catalog.jsonb_agg('null'::jsonb) from generate_series(1, 16)),
      'score', pg_catalog.jsonb_build_object('P1', 0, 'P2', 0)
    )
    when 'dots-and-boxes' then pg_catalog.jsonb_build_object(
      'lines', (select pg_catalog.jsonb_agg(false) from generate_series(1, 40)),
      'owners', (select pg_catalog.jsonb_agg('null'::jsonb) from generate_series(1, 16)),
      'score', pg_catalog.jsonb_build_object('P1', 0, 'P2', 0)
    )
    when 'stone-paper-scissors' then pg_catalog.jsonb_build_object(
      'score', pg_catalog.jsonb_build_object('P1', 0, 'P2', 0),
      'pending', pg_catalog.jsonb_build_object('P1', false, 'P2', false),
      'history', '[]'::jsonb
    )
    else null
  end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Board validation
-- ---------------------------------------------------------------------------
create or replace function public.is_valid_memory_match_board(p_board jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select pg_catalog.jsonb_typeof(p_board) = 'object'
    and pg_catalog.jsonb_typeof(p_board -> 'matched') = 'array'
    and pg_catalog.jsonb_array_length(p_board -> 'matched') = 16
    and pg_catalog.jsonb_typeof(p_board -> 'symbols') = 'array'
    and pg_catalog.jsonb_array_length(p_board -> 'symbols') = 16
    and pg_catalog.jsonb_typeof(p_board -> 'revealed') = 'array'
    and pg_catalog.jsonb_array_length(p_board -> 'revealed') <= 2
    and pg_catalog.jsonb_typeof(p_board #> '{score,P1}') = 'number'
    and pg_catalog.jsonb_typeof(p_board #> '{score,P2}') = 'number'
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_board -> 'symbols') as cell(value)
      where not (
        cell.value = 'null'::jsonb
        or (
          pg_catalog.jsonb_typeof(cell.value) = 'number'
          and (cell.value #>> '{}')::int between 0 and 7
        )
      )
    );
$function$;

create or replace function public.is_valid_dots_board(p_board jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select pg_catalog.jsonb_typeof(p_board) = 'object'
    and pg_catalog.jsonb_typeof(p_board -> 'lines') = 'array'
    and pg_catalog.jsonb_array_length(p_board -> 'lines') = 40
    and pg_catalog.jsonb_typeof(p_board -> 'owners') = 'array'
    and pg_catalog.jsonb_array_length(p_board -> 'owners') = 16
    and pg_catalog.jsonb_typeof(p_board #> '{score,P1}') = 'number'
    and pg_catalog.jsonb_typeof(p_board #> '{score,P2}') = 'number'
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_board -> 'owners') as cell(value)
      where cell.value not in ('null'::jsonb, '"P1"'::jsonb, '"P2"'::jsonb)
    );
$function$;

create or replace function public.is_valid_sps_board(p_board jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select pg_catalog.jsonb_typeof(p_board) = 'object'
    and pg_catalog.jsonb_typeof(p_board #> '{score,P1}') = 'number'
    and pg_catalog.jsonb_typeof(p_board #> '{score,P2}') = 'number'
    and pg_catalog.jsonb_typeof(p_board #> '{pending,P1}') = 'boolean'
    and pg_catalog.jsonb_typeof(p_board #> '{pending,P2}') = 'boolean'
    and pg_catalog.jsonb_typeof(p_board -> 'history') = 'array';
$function$;

create or replace function public.is_valid_match_board(p_game_id text, p_board jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case p_game_id
    when 'tic-tac-toe' then public.is_valid_tic_tac_toe_board(p_board)
    when 'connect-four' then public.is_valid_connect_four_board(p_board)
    when 'memory-match' then public.is_valid_memory_match_board(p_board)
    when 'dots-and-boxes' then public.is_valid_dots_board(p_board)
    when 'stone-paper-scissors' then public.is_valid_sps_board(p_board)
    else false
  end;
$function$;

alter table public.matches drop constraint matches_board_valid;
alter table public.matches
  add constraint matches_board_valid
  check (public.is_valid_match_board(game_id, board));

-- ---------------------------------------------------------------------------
-- 4. Hidden state (service-only)
-- ---------------------------------------------------------------------------
create table if not exists public.match_secrets (
  match_id uuid primary key references public.matches (id) on delete cascade,
  secret jsonb not null default '{}'::jsonb
);

alter table public.match_secrets enable row level security;
revoke all on table public.match_secrets from public, anon, authenticated;

create or replace function public.initial_secret_for_game(p_game_id text)
returns jsonb
language sql
volatile
set search_path to ''
as $function$
  select case p_game_id
    when 'memory-match' then pg_catalog.jsonb_build_object(
      'deck',
      (
        select pg_catalog.jsonb_agg(card.symbol order by pg_catalog.random())
        from (
          select symbol from generate_series(0, 7) as symbol
          union all
          select symbol from generate_series(0, 7) as symbol
        ) as card
      )
    )
    when 'stone-paper-scissors' then pg_catalog.jsonb_build_object('pending', '{}'::jsonb)
    else '{}'::jsonb
  end;
$function$;

create or replace function public.matches_create_secret()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.match_secrets (match_id, secret)
  values (new.id, public.initial_secret_for_game(new.game_id));
  return new;
end;
$function$;

revoke all on function public.matches_create_secret() from public, anon, authenticated;

drop trigger if exists matches_create_secret on public.matches;
create trigger matches_create_secret
  after insert on public.matches
  for each row execute function public.matches_create_secret();

-- ---------------------------------------------------------------------------
-- 5. Shared helpers
-- ---------------------------------------------------------------------------

-- Ends a match: sets the result, records both players' rows, closes the room,
-- and tells the room. Callers must already hold the room and match row locks.
create or replace function public.complete_match(
  p_match_id uuid,
  p_room_id uuid,
  p_board jsonb,
  p_version integer,
  p_winner_id uuid,
  p_is_draw boolean,
  p_player_x uuid,
  p_player_o uuid,
  p_score_x integer,
  p_score_o integer
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  update public.matches
  set
    board = p_board,
    current_turn = null,
    state_version = p_version,
    status = 'COMPLETED',
    winner_id = p_winner_id,
    ended_at = pg_catalog.now()
  where id = p_match_id;

  insert into public.match_results (match_id, player_id, result, score)
  values
    (
      p_match_id,
      p_player_x,
      case
        when p_is_draw then 'DRAW'
        when p_winner_id = p_player_x then 'WIN'
        else 'LOSS'
      end,
      p_score_x
    ),
    (
      p_match_id,
      p_player_o,
      case
        when p_is_draw then 'DRAW'
        when p_winner_id = p_player_o then 'WIN'
        else 'LOSS'
      end,
      p_score_o
    );

  update public.rooms
  set status = 'COMPLETED', last_activity_at = pg_catalog.now()
  where id = p_room_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'game_ended',
      'roomId', p_room_id,
      'matchId', p_match_id,
      'stateVersion', p_version,
      'winnerId', p_winner_id,
      'draw', p_is_draw
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );
end;
$function$;

-- Sends a non-final move event. The payload holds no hidden data.
create or replace function public.notify_match_move(
  p_room_id uuid,
  p_match_id uuid,
  p_version integer,
  p_player_id uuid,
  p_kind text
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  update public.rooms
  set last_activity_at = pg_catalog.now()
  where id = p_room_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'move_made',
      'roomId', p_room_id,
      'matchId', p_match_id,
      'stateVersion', p_version,
      'playerId', p_player_id,
      'kind', p_kind
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );
end;
$function$;

-- Dots & Boxes geometry. Lines 0..19 are horizontal (row * 4 + col); lines
-- 20..39 are vertical (20 + row * 5 + col). Boxes are numbered row * 4 + col.
create or replace function public.dots_box_sides(p_box integer)
returns integer[]
language sql
immutable
set search_path to ''
as $function$
  select array[
    (p_box / 4) * 4 + (p_box % 4),
    ((p_box / 4) + 1) * 4 + (p_box % 4),
    20 + (p_box / 4) * 5 + (p_box % 4),
    20 + (p_box / 4) * 5 + (p_box % 4) + 1
  ];
$function$;

create or replace function public.dots_boxes_for_line(p_line integer)
returns integer[]
language sql
immutable
set search_path to ''
as $function$
  select case
    when p_line < 20 then
      (case when p_line / 4 >= 1 then array[((p_line / 4) - 1) * 4 + (p_line % 4)] else '{}'::integer[] end)
      || (case when p_line / 4 <= 3 then array[(p_line / 4) * 4 + (p_line % 4)] else '{}'::integer[] end)
    else
      (case when ((p_line - 20) % 5) >= 1
        then array[((p_line - 20) / 5) * 4 + ((p_line - 20) % 5) - 1] else '{}'::integer[] end)
      || (case when ((p_line - 20) % 5) <= 3
        then array[((p_line - 20) / 5) * 4 + ((p_line - 20) % 5)] else '{}'::integer[] end)
  end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Memory Match
-- ---------------------------------------------------------------------------
create or replace function public.memory_match_move(
  p_match public.matches,
  p_player_id uuid,
  p_index integer,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_board jsonb := p_match.board;
  v_deck jsonb;
  v_visible jsonb;
  v_first integer;
  v_second integer;
  v_is_x boolean := p_player_id = p_match.player_x_id;
  v_mark text;
  v_other uuid;
  v_score_x integer;
  v_score_o integer;
  v_winner uuid;
  v_draw boolean := false;
  v_version integer := p_match.state_version + 1;
  v_cell integer;
begin
  if p_index is null or p_index < 0 or p_index > 15 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CELL');
  end if;
  if p_player_id is distinct from p_match.current_turn then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_YOUR_TURN');
  end if;

  select secret -> 'deck' into v_deck
  from public.match_secrets
  where match_id = p_match.id;
  if v_deck is null then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_UNAVAILABLE');
  end if;

  v_mark := case when v_is_x then 'P1' else 'P2' end;
  v_other := case when v_is_x then p_match.player_o_id else p_match.player_x_id end;

  -- A mismatch from the last turn is hidden when the next flip starts.
  if pg_catalog.jsonb_array_length(v_board -> 'revealed') = 2 then
    for v_cell in select (value)::integer from pg_catalog.jsonb_array_elements_text(v_board -> 'revealed') as value loop
      if not (v_board #>> array['matched', v_cell::text])::boolean then
        v_board := pg_catalog.jsonb_set(v_board, array['symbols', v_cell::text], 'null'::jsonb);
      end if;
    end loop;
    v_visible := '[]'::jsonb;
  else
    v_visible := v_board -> 'revealed';
  end if;

  if (v_board #>> array['matched', p_index::text])::boolean
    or exists (
      select 1 from pg_catalog.jsonb_array_elements_text(v_visible) as value
      where value::integer = p_index
    )
  then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'CARD_UNAVAILABLE');
  end if;

  v_board := pg_catalog.jsonb_set(
    v_board,
    '{revealed}',
    v_visible || pg_catalog.jsonb_build_array(p_index)
  );
  v_board := pg_catalog.jsonb_set(
    v_board,
    array['symbols', p_index::text],
    pg_catalog.to_jsonb((v_deck ->> p_index)::integer)
  );

  if pg_catalog.jsonb_array_length(v_board -> 'revealed') = 1 then
    update public.matches
    set board = v_board, state_version = v_version
    where id = p_match.id;
    perform public.notify_match_move(p_match.room_id, p_match.id, v_version, p_player_id, 'flip');
    return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
  end if;

  v_first := (v_board #>> '{revealed,0}')::integer;
  v_second := (v_board #>> '{revealed,1}')::integer;

  if v_deck ->> v_first = v_deck ->> v_second then
    -- Pair found: keep both cards face up, score it, and keep the turn.
    v_board := pg_catalog.jsonb_set(v_board, array['matched', v_first::text], 'true'::jsonb);
    v_board := pg_catalog.jsonb_set(v_board, array['matched', v_second::text], 'true'::jsonb);
    v_board := pg_catalog.jsonb_set(v_board, '{revealed}', '[]'::jsonb);
    v_board := pg_catalog.jsonb_set(
      v_board,
      array['score', v_mark],
      pg_catalog.to_jsonb((v_board #>> array['score', v_mark])::integer + 1)
    );

    if not exists (
      select 1 from pg_catalog.jsonb_array_elements(v_board -> 'matched') as m(value)
      where m.value = 'false'::jsonb
    ) then
      v_score_x := (v_board #>> '{score,P1}')::integer;
      v_score_o := (v_board #>> '{score,P2}')::integer;
      if v_score_x = v_score_o then
        v_draw := true;
      else
        v_winner := case when v_score_x > v_score_o then p_match.player_x_id else p_match.player_o_id end;
      end if;
      perform public.complete_match(
        p_match.id, p_match.room_id, v_board, v_version, v_winner, v_draw,
        p_match.player_x_id, p_match.player_o_id, v_score_x, v_score_o
      );
      return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
    end if;

    update public.matches
    set board = v_board, state_version = v_version
    where id = p_match.id;
    perform public.notify_match_move(p_match.room_id, p_match.id, v_version, p_player_id, 'pair');
    return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
  end if;

  -- Mismatch: the turn passes and both cards stay face up until the next flip.
  update public.matches
  set board = v_board, current_turn = v_other, state_version = v_version
  where id = p_match.id;
  perform public.notify_match_move(p_match.room_id, p_match.id, v_version, p_player_id, 'mismatch');
  return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
end;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Dots & Boxes
-- ---------------------------------------------------------------------------
create or replace function public.dots_move(
  p_match public.matches,
  p_player_id uuid,
  p_line integer,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_board jsonb := p_match.board;
  v_is_x boolean := p_player_id = p_match.player_x_id;
  v_mark text;
  v_box integer;
  v_taken integer := 0;
  v_score_x integer;
  v_score_o integer;
  v_winner uuid;
  v_draw boolean := false;
  v_version integer := p_match.state_version + 1;
begin
  if p_line is null or p_line < 0 or p_line >= 40 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CELL');
  end if;
  if p_player_id is distinct from p_match.current_turn then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_YOUR_TURN');
  end if;
  if (v_board #>> array['lines', p_line::text])::boolean then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'LINE_TAKEN');
  end if;

  v_mark := case when v_is_x then 'P1' else 'P2' end;
  v_board := pg_catalog.jsonb_set(v_board, array['lines', p_line::text], 'true'::jsonb);

  for v_box in select unnest(public.dots_boxes_for_line(p_line)) loop
    if (v_board #>> array['owners', v_box::text]) is null
      and (
        select bool_and((v_board #>> array['lines', side::text])::boolean)
        from unnest(public.dots_box_sides(v_box)) as side
      )
    then
      v_board := pg_catalog.jsonb_set(v_board, array['owners', v_box::text], pg_catalog.to_jsonb(v_mark));
      v_taken := v_taken + 1;
    end if;
  end loop;

  v_board := pg_catalog.jsonb_set(
    v_board,
    array['score', v_mark],
    pg_catalog.to_jsonb((v_board #>> array['score', v_mark])::integer + v_taken)
  );

  if not exists (
    select 1 from pg_catalog.jsonb_array_elements(v_board -> 'owners') as o(value)
    where o.value = 'null'::jsonb
  ) then
    v_score_x := (v_board #>> '{score,P1}')::integer;
    v_score_o := (v_board #>> '{score,P2}')::integer;
    if v_score_x = v_score_o then
      v_draw := true;
    else
      v_winner := case when v_score_x > v_score_o then p_match.player_x_id else p_match.player_o_id end;
    end if;
    perform public.complete_match(
      p_match.id, p_match.room_id, v_board, v_version, v_winner, v_draw,
      p_match.player_x_id, p_match.player_o_id, v_score_x, v_score_o
    );
    return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
  end if;

  -- Completing a box keeps the turn. A line that completes nothing passes it.
  update public.matches
  set
    board = v_board,
    current_turn = case
      when v_taken > 0 then p_player_id
      when v_is_x then p_match.player_o_id
      else p_match.player_x_id
    end,
    state_version = v_version
  where id = p_match.id;
  perform public.notify_match_move(p_match.room_id, p_match.id, v_version, p_player_id, 'line');
  return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
end;
$function$;

-- ---------------------------------------------------------------------------
-- 8. Stone Paper Scissors
-- ---------------------------------------------------------------------------
create or replace function public.sps_choose(
  p_match public.matches,
  p_player_id uuid,
  p_choice text,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_board jsonb := p_match.board;
  v_secret jsonb;
  v_pending jsonb;
  v_is_x boolean := p_player_id = p_match.player_x_id;
  v_mark text;
  v_p1 text;
  v_p2 text;
  v_round_winner text;
  v_round jsonb;
  v_score_x integer;
  v_score_o integer;
  v_winner uuid;
  v_version integer := p_match.state_version + 1;
begin
  if p_choice is null or p_choice not in ('stone', 'paper', 'scissors') then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CHOICE');
  end if;

  select secret into v_secret
  from public.match_secrets
  where match_id = p_match.id;
  if v_secret is null then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_UNAVAILABLE');
  end if;

  v_mark := case when v_is_x then 'P1' else 'P2' end;
  v_pending := coalesce(v_secret -> 'pending', '{}'::jsonb);

  if v_pending ->> v_mark is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_CHOSEN');
  end if;

  v_pending := pg_catalog.jsonb_set(v_pending, array[v_mark], pg_catalog.to_jsonb(p_choice));

  if v_pending ->> 'P1' is null or v_pending ->> 'P2' is null then
    -- Only one pick is in. Store it as hidden, and show only that it was made.
    update public.match_secrets
    set secret = pg_catalog.jsonb_set(v_secret, '{pending}', v_pending)
    where match_id = p_match.id;
    v_board := pg_catalog.jsonb_set(v_board, array['pending', v_mark], 'true'::jsonb);
    update public.matches
    set board = v_board, state_version = v_version
    where id = p_match.id;
    perform public.notify_match_move(p_match.room_id, p_match.id, v_version, p_player_id, 'pick');
    return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
  end if;

  -- Both picks are in: resolve the round.
  v_p1 := v_pending ->> 'P1';
  v_p2 := v_pending ->> 'P2';
  v_round_winner := case
    when v_p1 = v_p2 then null
    when (v_p1 = 'stone' and v_p2 = 'scissors')
      or (v_p1 = 'scissors' and v_p2 = 'paper')
      or (v_p1 = 'paper' and v_p2 = 'stone') then 'P1'
    else 'P2'
  end;

  v_round := pg_catalog.jsonb_build_object('P1', v_p1, 'P2', v_p2, 'winner', v_round_winner);
  v_board := pg_catalog.jsonb_set(
    v_board,
    '{history}',
    (v_board -> 'history') || pg_catalog.jsonb_build_array(v_round)
  );
  v_board := pg_catalog.jsonb_set(v_board, '{pending,P1}', 'false'::jsonb);
  v_board := pg_catalog.jsonb_set(v_board, '{pending,P2}', 'false'::jsonb);

  if v_round_winner is not null then
    v_board := pg_catalog.jsonb_set(
      v_board,
      array['score', v_round_winner],
      pg_catalog.to_jsonb((v_board #>> array['score', v_round_winner])::integer + 1)
    );
  end if;

  update public.match_secrets
  set secret = pg_catalog.jsonb_set(v_secret, '{pending}', '{}'::jsonb)
  where match_id = p_match.id;

  v_score_x := (v_board #>> '{score,P1}')::integer;
  v_score_o := (v_board #>> '{score,P2}')::integer;

  if v_score_x >= 3 or v_score_o >= 3 then
    v_winner := case when v_score_x >= 3 then p_match.player_x_id else p_match.player_o_id end;
    perform public.complete_match(
      p_match.id, p_match.room_id, v_board, v_version, v_winner, false,
      p_match.player_x_id, p_match.player_o_id, v_score_x, v_score_o
    );
    return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
  end if;

  update public.matches
  set board = v_board, state_version = v_version
  where id = p_match.id;
  perform public.notify_match_move(p_match.room_id, p_match.id, v_version, p_player_id, 'round');
  return pg_catalog.jsonb_build_object('ok', true, 'match', public.match_payload(p_match.id));
end;
$function$;

-- ---------------------------------------------------------------------------
-- 9. Single entry point for moves
-- ---------------------------------------------------------------------------
-- p_action shapes:
--   tic-tac-toe, connect-four : { "cell": n }   (column for Connect Four)
--   memory-match              : { "cell": n }   (card 0..15)
--   dots-and-boxes            : { "cell": n }   (line 0..39)
--   stone-paper-scissors      : { "choice": "stone" | "paper" | "scissors" }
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
  if v_match.state_version <> p_expected_version then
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

-- ---------------------------------------------------------------------------
-- 10. Grants: helpers and the entry point are trusted-service only
-- ---------------------------------------------------------------------------
revoke all on function public.initial_secret_for_game(text) from public, anon, authenticated;
revoke all on function public.complete_match(uuid, uuid, jsonb, integer, uuid, boolean, uuid, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.notify_match_move(uuid, uuid, integer, uuid, text) from public, anon, authenticated;
revoke all on function public.memory_match_move(public.matches, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.dots_move(public.matches, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.sps_choose(public.matches, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.make_match_action(uuid, uuid, jsonb, integer) from public, anon, authenticated;
grant execute on function public.make_match_action(uuid, uuid, jsonb, integer) to service_role;
