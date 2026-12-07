-- Ludo: when every real player has gone without leaving, bots keep the match going.
-- The room expires after 5 minutes with no real player present (not at once).
-- An explicit leave by everyone still ends the room immediately (leave_room is unchanged).

alter table public.matches add column if not exists bots_only_since timestamptz;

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

  update public.rooms set last_activity_at = pg_catalog.now() where id = v_room.id;

  -- No real player present: start the 5-minute clock (bots keep playing meanwhile).
  update public.matches as m
  set bots_only_since = coalesce(m.bots_only_since, pg_catalog.now())
  where m.id = p_match_id
    and not exists (
      select 1
      from public.match_seats as s
      join public.players as p on p.id = s.player_id
      where s.match_id = p_match_id
        and s.seat_kind = 'HUMAN'
        and p.last_seen_at > pg_catalog.now() - interval '45 seconds'
    );

  perform public.ludo_run_bots(p_match_id);
  return v_count;
end;
$$;

-- Ends an ACTIVE ludo match and its room once no real player has been present for 5 minutes.
create or replace function public.expire_bot_only_ludo_matches()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_n integer := 0;
begin
  for v_row in
    select m.id, m.room_id, m.bots_only_since,
      exists (
        select 1
        from public.match_seats s
        join public.players p on p.id = s.player_id
        where s.match_id = m.id
          and s.seat_kind = 'HUMAN'
          and p.last_seen_at > pg_catalog.now() - interval '45 seconds'
      ) as human_present
    from public.matches m
    where m.game_id = 'ludo'
      and m.status = 'ACTIVE'
    for update of m skip locked
  loop
    if v_row.human_present then
      update public.matches set bots_only_since = null
      where id = v_row.id and bots_only_since is not null;
    elsif v_row.bots_only_since is null then
      update public.matches set bots_only_since = pg_catalog.now() where id = v_row.id;
    elsif v_row.bots_only_since < pg_catalog.now() - interval '5 minutes' then
      insert into public.room_expiry_audit (room_id, room_status_before, reason)
      select r.id, r.status, 'ROOM_INACTIVE'
      from public.rooms r
      where r.id = v_row.room_id and r.status not in ('COMPLETED', 'EXPIRED');

      -- Match first, then room (the room guard rejects expiring a room with an ACTIVE match).
      update public.matches
      set status = 'ABANDONED', ended_at = pg_catalog.now(), current_turn = null
      where id = v_row.id;

      update public.rooms
      set status = 'EXPIRED', last_activity_at = pg_catalog.now()
      where id = v_row.room_id and status not in ('COMPLETED', 'EXPIRED');

      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.expire_bot_only_ludo_matches() from public, anon, authenticated;

select cron.schedule('expire-bot-only-ludo', '* * * * *', $$select public.expire_bot_only_ludo_matches();$$);
