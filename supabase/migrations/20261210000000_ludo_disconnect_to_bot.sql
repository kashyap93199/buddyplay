-- Ludo: a real player who leaves or goes offline keeps the seat for 45 seconds.
-- If still offline after 45 s, the seat becomes a bot (permanently), and the match goes on.
-- Leaving a Ludo room no longer abandons the match. The room expires and the match ends only
-- when no real player is left in the room.

-- Converts stale human seats of one Ludo match to bots. Called only by ludo_process_due_timeouts.
create or replace function public.ludo_disconnect_seats(p_match_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_room public.rooms%rowtype;
  v_match public.matches%rowtype;
  v_converted uuid[];
  v_count integer;
  v_new_host uuid;
begin
  -- Lock order matches leave_room and ludo_bot_step: room first, then match.
  select matches.room_id into v_room_id
  from public.matches
  where matches.id = p_match_id;
  if not found then
    return 0;
  end if;

  select * into v_room from public.rooms where id = v_room_id for update;
  select * into v_match from public.matches where id = p_match_id for update;
  if v_match.game_id <> 'ludo' or v_match.status <> 'ACTIVE' then
    return 0;
  end if;

  with stale as (
    update public.match_seats as s
    set seat_kind = 'BOT',
        took_over_from = s.player_id,
        player_id = null
    from public.players as p
    where s.match_id = p_match_id
      and s.seat_kind = 'HUMAN'
      and p.id = s.player_id
      and p.last_seen_at is not null
      and p.last_seen_at < pg_catalog.now() - interval '45 seconds'
    returning s.took_over_from as pid
  )
  select coalesce(array_agg(pid), '{}') into v_converted from stale;

  v_count := coalesce(array_length(v_converted, 1), 0);
  if v_count = 0 then
    return 0;
  end if;

  delete from public.room_players
  where room_id = v_room.id and player_id = any(v_converted);

  if v_room.host_id = any(v_converted) then
    select player_id into v_new_host
    from public.room_players
    where room_id = v_room.id
    order by joined_at asc, player_id asc
    limit 1;
    if v_new_host is not null then
      update public.rooms set host_id = v_new_host where id = v_room.id;
      update public.room_players set role = 'host'
      where room_id = v_room.id and player_id = v_new_host;
    end if;
  end if;

  if not exists (select 1 from public.room_players where room_id = v_room.id) then
    -- No real player is left: the match ends and the room expires.
    update public.matches
    set status = 'ABANDONED', ended_at = pg_catalog.now(), current_turn = null
    where id = p_match_id;
    update public.rooms
    set status = 'EXPIRED', last_activity_at = pg_catalog.now()
    where id = v_room.id;
    return v_count;
  end if;

  update public.rooms set last_activity_at = pg_catalog.now() where id = v_room.id;
  -- If the seat whose turn it is just became a bot, let the bot play on the next tick.
  perform public.ludo_run_bots(p_match_id);
  return v_count;
end;
$$;

revoke all on function public.ludo_disconnect_seats(uuid) from public, anon, authenticated;

-- leave_room: a Ludo match keeps running after a real player leaves.
create or replace function public.leave_room(
  p_room_id uuid,
  p_player_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms%rowtype;
  v_deleted integer;
  v_remaining integer;
  v_new_host uuid;
  v_ludo_active boolean;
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

  v_ludo_active := exists (
    select 1
    from public.matches
    where room_id = p_room_id and status = 'ACTIVE' and game_id = 'ludo'
  );

  select pg_catalog.count(*)
  into v_remaining
  from public.room_players
  where room_id = p_room_id;

  if v_remaining = 0 then
    -- Nobody real is left: end every active match, then expire the room.
    update public.matches
    set status = 'ABANDONED', ended_at = pg_catalog.now(), current_turn = null
    where room_id = p_room_id and status = 'ACTIVE';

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
        when v_room.status = 'PLAYING' and not v_ludo_active then 'COMPLETED'
        when v_room.status = 'READY' then 'WAITING'
        else status
      end,
      last_activity_at = pg_catalog.now()
    where id = p_room_id;

    -- Ludo matches stay ACTIVE: the leaver's seat turns into a bot after 45 s (ludo_disconnect_seats).
    update public.matches
    set status = 'ABANDONED', ended_at = pg_catalog.now(), current_turn = null
    where room_id = p_room_id and status = 'ACTIVE' and game_id <> 'ludo';
  end if;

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

-- Cron entry point (every 10 s): first convert stale human seats, then play due turns.
create or replace function public.ludo_process_due_timeouts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_n integer := 0;
begin
  for v_id in
    select distinct m.id
    from public.matches as m
    join public.match_seats as s on s.match_id = m.id and s.seat_kind = 'HUMAN'
    join public.players as p on p.id = s.player_id
    where m.game_id = 'ludo'
      and m.status = 'ACTIVE'
      and p.last_seen_at is not null
      and p.last_seen_at < pg_catalog.now() - interval '45 seconds'
    limit 50
  loop
    begin
      perform public.ludo_disconnect_seats(v_id);
    exception when others then
      raise warning 'ludo seat conversion skipped for match %: %', v_id, sqlerrm;
    end;
  end loop;

  for v_id in
    select m.id
    from public.matches as m
    where m.game_id = 'ludo'
      and m.status = 'ACTIVE'
      and m.turn_deadline <= pg_catalog.now()
    order by m.turn_deadline
    limit 50
  loop
    begin
      if (public.ludo_timeout_action(v_id) ->> 'ok')::boolean then
        v_n := v_n + 1;
      end if;
    exception when others then
      raise warning 'ludo timeout skipped for match %: %', v_id, sqlerrm;
    end;
  end loop;

  return v_n;
end;
$$;
