-- Ludo rules in SQL (phase 2 step 1). Mirrors src/games/ludo/engine.ts.
-- Pure functions only: no table writes. Only the service role may run them.
--
-- Board shape (matches.board):
--   { players: [{color, tokens: [4 ints], rank: int|null}], turn, phase: ROLL|MOVE,
--     dice: 1..6|null, lastRoll: 1..6|null, sixStreak: 0..3, ranked: [colour],
--     status: IN_PROGRESS|FINISHED }
-- Tokens: -1 base, 0..50 shared loop, 51..55 home column, 56 finished.

create or replace function public.ludo_start_offset(p_color text)
returns integer
language sql
immutable
set search_path to ''
as $function$
  select case p_color when 'red' then 0 when 'green' then 13 when 'yellow' then 26 when 'blue' then 39 end;
$function$;

create or replace function public.ludo_abs_square(p_color text, p_progress integer)
returns integer
language sql
immutable
set search_path to ''
as $function$
  select case when p_progress between 0 and 50 then (public.ludo_start_offset(p_color) + p_progress) % 52 end;
$function$;

create or replace function public.ludo_is_safe(p_square integer)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select p_square in (0, 8, 13, 21, 26, 34, 39, 47);
$function$;

create or replace function public.ludo_can_move(p_progress integer, p_dice integer)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case
    when p_progress = 56 then false
    when p_progress = -1 then p_dice = 6
    else p_progress + p_dice <= 56
  end;
$function$;

create or replace function public.ludo_tokens_of(p_board jsonb, p_color text)
returns integer[]
language sql
immutable
set search_path to ''
as $function$
  select array(
    select (t.value)::integer
    from jsonb_array_elements(p.obj -> 'tokens') with ordinality as t(value, ord)
    order by t.ord
  )
  from jsonb_array_elements(p_board -> 'players') as p(obj)
  where p.obj ->> 'color' = p_color;
$function$;

create or replace function public.ludo_rank_of(p_board jsonb, p_color text)
returns integer
language sql
immutable
set search_path to ''
as $function$
  select case when (p.obj -> 'rank') = 'null'::jsonb then null else (p.obj ->> 'rank')::integer end
  from jsonb_array_elements(p_board -> 'players') as p(obj)
  where p.obj ->> 'color' = p_color;
$function$;

create or replace function public.ludo_set_tokens(p_board jsonb, p_color text, p_tokens integer[])
returns jsonb
language sql
immutable
set search_path to ''
as $function$
  select jsonb_set(p_board, '{players}', (
    select jsonb_agg(
      case when x.obj ->> 'color' = p_color
        then jsonb_set(x.obj, '{tokens}', to_jsonb(p_tokens))
        else x.obj
      end
      order by x.ord
    )
    from jsonb_array_elements(p_board -> 'players') with ordinality as x(obj, ord)
  ));
$function$;

create or replace function public.ludo_set_rank(p_board jsonb, p_color text, p_rank integer)
returns jsonb
language sql
immutable
set search_path to ''
as $function$
  select jsonb_set(p_board, '{players}', (
    select jsonb_agg(
      case when x.obj ->> 'color' = p_color
        then jsonb_set(x.obj, '{rank}', to_jsonb(p_rank))
        else x.obj
      end
      order by x.ord
    )
    from jsonb_array_elements(p_board -> 'players') with ordinality as x(obj, ord)
  ));
$function$;

create or replace function public.ludo_initial_board(p_colors text[])
returns jsonb
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_ordered text[];
begin
  if p_colors is null or cardinality(p_colors) not between 2 and 4 then
    raise exception 'Ludo needs 2 to 4 players.';
  end if;
  if (select count(distinct c) from unnest(p_colors) as c) <> cardinality(p_colors) then
    raise exception 'Duplicate Ludo colour.';
  end if;
  if exists (select 1 from unnest(p_colors) as c where c not in ('red', 'green', 'yellow', 'blue')) then
    raise exception 'Unknown Ludo colour.';
  end if;
  select array_agg(c.color order by c.ord) into v_ordered
  from unnest(array['red', 'green', 'yellow', 'blue']) with ordinality as c(color, ord)
  where c.color = any(p_colors);
  return jsonb_build_object(
    'players', (
      select jsonb_agg(jsonb_build_object('color', color, 'tokens', '[-1,-1,-1,-1]'::jsonb, 'rank', null) order by ord)
      from unnest(v_ordered) with ordinality as p(color, ord)
    ),
    'turn', v_ordered[1],
    'phase', 'ROLL',
    'dice', null,
    'lastRoll', null,
    'sixStreak', 0,
    'ranked', '[]'::jsonb,
    'status', 'IN_PROGRESS'
  );
end;
$function$;

create or replace function public.ludo_next_active(p_board jsonb)
returns text
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_colors text[];
  v_ranks integer[];
  v_n integer;
  v_idx integer;
  v_cand integer;
begin
  select array_agg(x.obj ->> 'color' order by x.ord),
         array_agg(case when (x.obj -> 'rank') = 'null'::jsonb then null else (x.obj ->> 'rank')::integer end order by x.ord)
    into v_colors, v_ranks
  from jsonb_array_elements(p_board -> 'players') with ordinality as x(obj, ord);
  v_n := cardinality(v_colors);
  v_idx := array_position(v_colors, p_board ->> 'turn');
  for step in 1..v_n loop
    v_cand := ((v_idx - 1 + step) % v_n) + 1;
    if v_ranks[v_cand] is null then
      return v_colors[v_cand];
    end if;
  end loop;
  return p_board ->> 'turn';
end;
$function$;

create or replace function public.ludo_end_turn(p_board jsonb, p_keep boolean)
returns jsonb
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_turn text;
  v_streak integer;
begin
  if p_keep or (p_board ->> 'status') = 'FINISHED' then
    v_turn := p_board ->> 'turn';
  else
    v_turn := public.ludo_next_active(p_board);
  end if;
  if p_keep then
    v_streak := (p_board ->> 'sixStreak')::integer;
  else
    v_streak := 0;
  end if;
  return p_board || jsonb_build_object('turn', v_turn, 'phase', 'ROLL', 'dice', null, 'sixStreak', v_streak);
end;
$function$;

create or replace function public.ludo_legal_tokens(p_board jsonb)
returns integer[]
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_tokens integer[];
  v_dice integer;
  v_out integer[] := '{}';
  i integer;
begin
  if (p_board ->> 'status') <> 'IN_PROGRESS' or (p_board ->> 'phase') <> 'MOVE'
     or p_board -> 'dice' is null or p_board -> 'dice' = 'null'::jsonb then
    return v_out;
  end if;
  v_dice := (p_board ->> 'dice')::integer;
  v_tokens := public.ludo_tokens_of(p_board, p_board ->> 'turn');
  if v_tokens is null then
    return v_out;
  end if;
  for i in 1..cardinality(v_tokens) loop
    if public.ludo_can_move(v_tokens[i], v_dice) then
      v_out := v_out || (i - 1);
    end if;
  end loop;
  return v_out;
end;
$function$;

-- Same choice as chooseBotToken in the engine: capture, then finish, then leave base, then furthest.
create or replace function public.ludo_bot_token(p_board jsonb)
returns integer
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_legal integer[];
  v_turn text;
  v_dice integer;
  v_mine integer[];
  v_best integer := null;
  v_best_score integer := null;
  v_token integer;
  v_from integer;
  v_to integer;
  v_score integer;
  v_landing integer;
  v_hits boolean;
begin
  v_legal := public.ludo_legal_tokens(p_board);
  if v_legal is null or cardinality(v_legal) = 0 then
    return null;
  end if;
  v_turn := p_board ->> 'turn';
  v_dice := (p_board ->> 'dice')::integer;
  v_mine := public.ludo_tokens_of(p_board, v_turn);
  foreach v_token in array v_legal loop
    v_from := v_mine[v_token + 1];
    v_to := case when v_from = -1 then 0 else v_from + v_dice end;
    v_score := v_to;
    if v_to = 56 then v_score := v_score + 1000; end if;
    if v_from = -1 then v_score := v_score + 500; end if;
    v_landing := public.ludo_abs_square(v_turn, v_to);
    if v_landing is not null and not public.ludo_is_safe(v_landing) then
      select exists (
        select 1
        from jsonb_array_elements(p_board -> 'players') as p(obj)
        cross join lateral unnest(public.ludo_tokens_of(p_board, p.obj ->> 'color')) as tok(progress)
        where (p.obj ->> 'color') <> v_turn
          and public.ludo_abs_square(p.obj ->> 'color', tok.progress) = v_landing
      ) into v_hits;
      if v_hits then v_score := v_score + 2000; end if;
    end if;
    if v_best_score is null or v_score > v_best_score then
      v_best := v_token;
      v_best_score := v_score;
    end if;
  end loop;
  return v_best;
end;
$function$;

-- One action: {"type":"roll"} (uses p_die), {"type":"move","token":n}, or {"type":"auto"} (roll with p_die if
-- needed, then the bot's move). Returns {ok, board, captured} or {ok:false, reason}.
create or replace function public.ludo_apply(p_board jsonb, p_action jsonb, p_die integer)
returns jsonb
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_board jsonb := p_board;
  v_type text := p_action ->> 'type';
  v_r jsonb;
  v_r2 jsonb;
  v_turn text;
  v_dice integer;
  v_token integer;
  v_from integer;
  v_to integer;
  v_landing integer;
  v_mine integer[];
  v_other integer[];
  v_oc text;
  v_changed boolean;
  v_legal integer[];
  v_streak integer;
  v_finished boolean;
  v_remaining integer;
  v_last text;
  v_bonus boolean;
  v_captured text[] := '{}';
  i integer;
  j integer;
begin
  if (p_board ->> 'status') <> 'IN_PROGRESS' then
    return jsonb_build_object('ok', false, 'reason', 'GAME_OVER');
  end if;

  if v_type = 'auto' then
    v_r := jsonb_build_object('ok', true, 'board', p_board, 'captured', '[]'::jsonb);
    if (p_board ->> 'phase') = 'ROLL' then
      v_r := public.ludo_apply(p_board, '{"type":"roll"}'::jsonb, p_die);
      if not (v_r ->> 'ok')::boolean then
        return v_r;
      end if;
      if (v_r -> 'board' ->> 'phase') <> 'MOVE' then
        return v_r;
      end if;
    end if;
    v_token := public.ludo_bot_token(v_r -> 'board');
    if v_token is null then
      return jsonb_build_object('ok', false, 'reason', 'ILLEGAL_TOKEN');
    end if;
    v_r2 := public.ludo_apply(v_r -> 'board', jsonb_build_object('type', 'move', 'token', v_token), null);
    if not (v_r2 ->> 'ok')::boolean then
      return v_r2;
    end if;
    return jsonb_build_object(
      'ok', true,
      'board', v_r2 -> 'board',
      'captured', (v_r -> 'captured') || (v_r2 -> 'captured')
    );
  end if;

  if v_type = 'roll' then
    if (p_board ->> 'phase') <> 'ROLL' then
      return jsonb_build_object('ok', false, 'reason', 'WRONG_PHASE');
    end if;
    if p_die is null or p_die < 1 or p_die > 6 then
      return jsonb_build_object('ok', false, 'reason', 'INVALID_DICE');
    end if;
    v_streak := case when p_die = 6 then (p_board ->> 'sixStreak')::integer + 1 else 0 end;
    if v_streak = 3 then
      -- Third 6 in a row: the turn is forfeited with no move.
      v_board := p_board || jsonb_build_object('lastRoll', p_die, 'sixStreak', 3);
      return jsonb_build_object('ok', true, 'board', public.ludo_end_turn(v_board, false), 'captured', '[]'::jsonb);
    end if;
    v_board := p_board || jsonb_build_object(
      'dice', p_die, 'lastRoll', p_die, 'phase', 'MOVE', 'sixStreak', v_streak
    );
    if cardinality(public.ludo_legal_tokens(v_board)) is null
       or cardinality(public.ludo_legal_tokens(v_board)) = 0 then
      -- No legal move: a 6 is still an extra turn, any other roll passes the turn.
      return jsonb_build_object('ok', true, 'board', public.ludo_end_turn(v_board, p_die = 6), 'captured', '[]'::jsonb);
    end if;
    return jsonb_build_object('ok', true, 'board', v_board, 'captured', '[]'::jsonb);
  end if;

  if v_type = 'move' then
    if (p_board ->> 'phase') <> 'MOVE' or p_board -> 'dice' is null or p_board -> 'dice' = 'null'::jsonb then
      return jsonb_build_object('ok', false, 'reason', 'WRONG_PHASE');
    end if;
    v_token := (p_action ->> 'token')::integer;
    v_legal := public.ludo_legal_tokens(p_board);
    if v_token is null or v_legal is null or not (v_token = any(v_legal)) then
      return jsonb_build_object('ok', false, 'reason', 'ILLEGAL_TOKEN');
    end if;

    v_turn := p_board ->> 'turn';
    v_dice := (p_board ->> 'dice')::integer;
    v_mine := public.ludo_tokens_of(p_board, v_turn);
    v_from := v_mine[v_token + 1];
    v_to := case when v_from = -1 then 0 else v_from + v_dice end;
    v_mine[v_token + 1] := v_to;
    v_board := public.ludo_set_tokens(p_board, v_turn, v_mine);

    -- Capture: other colours' tokens on the same non-safe loop square go back to base.
    v_landing := public.ludo_abs_square(v_turn, v_to);
    if v_landing is not null and not public.ludo_is_safe(v_landing) then
      for j in 1..jsonb_array_length(v_board -> 'players') loop
        v_oc := v_board -> 'players' -> (j - 1) ->> 'color';
        if v_oc <> v_turn then
          v_other := public.ludo_tokens_of(v_board, v_oc);
          v_changed := false;
          for i in 1..cardinality(v_other) loop
            if public.ludo_abs_square(v_oc, v_other[i]) = v_landing then
              v_other[i] := -1;
              v_changed := true;
              if not (v_oc = any(v_captured)) then
                v_captured := v_captured || v_oc;
              end if;
            end if;
          end loop;
          if v_changed then
            v_board := public.ludo_set_tokens(v_board, v_oc, v_other);
          end if;
        end if;
      end loop;
    end if;

    -- Finishing: a player with all four tokens home takes the next rank.
    v_finished := coalesce((select bool_and(t = 56) from unnest(public.ludo_tokens_of(v_board, v_turn)) as t), false);
    if v_finished and public.ludo_rank_of(v_board, v_turn) is null then
      v_board := public.ludo_set_rank(v_board, v_turn, jsonb_array_length(v_board -> 'ranked') + 1);
      v_board := jsonb_set(v_board, '{ranked}', (v_board -> 'ranked') || to_jsonb(v_turn));
    end if;

    select count(*) into v_remaining
    from jsonb_array_elements(v_board -> 'players') as p(obj)
    where (p.obj -> 'rank') = 'null'::jsonb;
    if v_remaining <= 1 then
      if v_remaining = 1 then
        select p.obj ->> 'color' into v_last
        from jsonb_array_elements(v_board -> 'players') as p(obj)
        where (p.obj -> 'rank') = 'null'::jsonb;
        v_board := public.ludo_set_rank(v_board, v_last, jsonb_array_length(v_board -> 'ranked') + 1);
        v_board := jsonb_set(v_board, '{ranked}', (v_board -> 'ranked') || to_jsonb(v_last));
      end if;
      v_board := v_board || jsonb_build_object('status', 'FINISHED');
    end if;

    -- A 6 or a capture gives a bonus roll to the same player, unless that player has just finished.
    v_bonus := (v_dice = 6 or cardinality(v_captured) > 0)
      and public.ludo_rank_of(v_board, v_turn) is null
      and (v_board ->> 'status') = 'IN_PROGRESS';
    v_board := v_board || jsonb_build_object('dice', null, 'phase', 'ROLL');
    v_board := public.ludo_end_turn(v_board, v_bonus);
    return jsonb_build_object('ok', true, 'board', v_board, 'captured', to_jsonb(v_captured));
  end if;

  return jsonb_build_object('ok', false, 'reason', 'INVALID_ACTION');
end;
$function$;

revoke all on function public.ludo_start_offset(text) from public, anon, authenticated;
revoke all on function public.ludo_abs_square(text, integer) from public, anon, authenticated;
revoke all on function public.ludo_is_safe(integer) from public, anon, authenticated;
revoke all on function public.ludo_can_move(integer, integer) from public, anon, authenticated;
revoke all on function public.ludo_tokens_of(jsonb, text) from public, anon, authenticated;
revoke all on function public.ludo_rank_of(jsonb, text) from public, anon, authenticated;
revoke all on function public.ludo_set_tokens(jsonb, text, integer[]) from public, anon, authenticated;
revoke all on function public.ludo_set_rank(jsonb, text, integer) from public, anon, authenticated;
revoke all on function public.ludo_initial_board(text[]) from public, anon, authenticated;
revoke all on function public.ludo_next_active(jsonb) from public, anon, authenticated;
revoke all on function public.ludo_end_turn(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.ludo_legal_tokens(jsonb) from public, anon, authenticated;
revoke all on function public.ludo_bot_token(jsonb) from public, anon, authenticated;
revoke all on function public.ludo_apply(jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.ludo_apply(jsonb, jsonb, integer) to service_role;
grant execute on function public.ludo_initial_board(text[]) to service_role;
