-- BuddyPlay Ludo: 51-cell outer route. Home entry is directly after the last outer cell.
--
-- Why: the 52-cell route (20261205) made every colour walk the square just before its start,
-- and that square touches its home lane only at a corner. Each colour now walks the 51 outer
-- squares from its start (progress 0..50), turns straight into its own home lane (51..55),
-- and reaches the centre at 56. Dice must match the remaining distance exactly.
--
-- Changed (only these functions; everything else stays from 20261205):
--   * ludo_abs_square: outer progress 0..50 (was 0..51). Track modulus stays 52.
--   * ludo_can_move: the finish is 56 (was 57).
--   * ludo_bot_token, ludo_apply: the finish is 56, bonus roll on reaching 56.
--   * is_valid_ludo_board: token range -1..56.
--   * ludo_commit_board: finished token value 56.
-- Tokens: -1 base, 0..50 outer loop (51 squares), 51..55 home lane, 56 finished.
-- Start offsets and safe squares do not change.
-- Existing matches: tokens in progress at 51..57 under the old numbering are not converted.
-- Apply to production only with separate approval, and only when no live Ludo matches are in progress.

create or replace function public.ludo_abs_square(p_color text, p_progress integer)
returns integer
language sql
immutable
set search_path to ''
as $function$
  select case when p_progress between 0 and 50 then (public.ludo_start_offset(p_color) + p_progress) % 52 end;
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

    -- A 6, a capture, or a token reaching the centre gives a bonus roll to the same player,
    -- unless that player has just finished (all four tokens home).
    v_bonus := (v_dice = 6 or cardinality(v_captured) > 0 or v_to = 56)
      and public.ludo_rank_of(v_board, v_turn) is null
      and (v_board ->> 'status') = 'IN_PROGRESS';
    v_board := v_board || jsonb_build_object('dice', null, 'phase', 'ROLL');
    v_board := public.ludo_end_turn(v_board, v_bonus);
    return jsonb_build_object('ok', true, 'board', v_board, 'captured', to_jsonb(v_captured));
  end if;

  return jsonb_build_object('ok', false, 'reason', 'INVALID_ACTION');
end;
$function$;

create or replace function public.is_valid_ludo_board(p_board jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select
    pg_catalog.jsonb_typeof(p_board) = 'object'
    and pg_catalog.jsonb_typeof(p_board -> 'players') = 'array'
    and pg_catalog.jsonb_array_length(p_board -> 'players') between 2 and 4
    and pg_catalog.jsonb_typeof(p_board -> 'ranked') = 'array'
    and (p_board ->> 'status') in ('IN_PROGRESS', 'FINISHED')
    and (p_board ->> 'phase') in ('ROLL', 'MOVE')
    and (p_board ->> 'turn') in ('red', 'green', 'yellow', 'blue')
    and (p_board -> 'dice' = 'null'::jsonb or (p_board ->> 'dice') ~ '^[1-6]$')
    and (p_board -> 'lastRoll' = 'null'::jsonb or (p_board ->> 'lastRoll') ~ '^[1-6]$')
    and (p_board ->> 'sixStreak') ~ '^[0-3]$'
    and (
      select count(distinct pl ->> 'color') = pg_catalog.jsonb_array_length(p_board -> 'players')
      from pg_catalog.jsonb_array_elements(p_board -> 'players') as pl
    )
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_board -> 'players') as pl
      where pg_catalog.jsonb_typeof(pl) <> 'object'
        or (pl ->> 'color') not in ('red', 'green', 'yellow', 'blue')
        or pg_catalog.jsonb_typeof(pl -> 'tokens') <> 'array'
        or pg_catalog.jsonb_array_length(pl -> 'tokens') <> 4
        or not (pl -> 'rank' = 'null'::jsonb or (pl ->> 'rank') ~ '^[1-4]$')
        or exists (
          select 1
          from pg_catalog.jsonb_array_elements(pl -> 'tokens') as t
          where pg_catalog.jsonb_typeof(t) <> 'number'
            or (t #>> '{}') !~ '^-?[0-9]{1,2}$'
            or (case when (t #>> '{}') ~ '^-?[0-9]{1,2}$' then (t #>> '{}')::integer else 99 end)
               not between -1 and 56
        )
    );
$function$;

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
