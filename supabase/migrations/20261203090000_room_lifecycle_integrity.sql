-- Room lifecycle integrity.
--
-- Defects fixed (database level, not frontend):
--   * The expiry sweep expired PLAYING rooms that had an ACTIVE match.
--     The sweep now skips them, and a trigger refuses the EXPIRED transition for any
--     room that still has an ACTIVE match. Expirations are written to room_expiry_audit.
--   * Host recovery was dropped from heartbeat_room (rematch migration rewrote the
--     function from an older baseline). heartbeat_room calls recover_stale_room_host
--     again and refreshes players.last_seen_at, which host recovery reads.
--   * heartbeat_room read the room status without a lock, so it could return ok for a
--     room that the sweep expired at the same moment. It now locks the room first.
--   * request_match_rematch, accept_match_rematch and make_match_move locked the match
--     before the room, the reverse of the order used everywhere else. They now lock the
--     room first, which removes the deadlock cycle between them.
--   * Host recovery demoted a READY room to WAITING. Nothing can promote it back while
--     the room is full, so the new host could never start the game. Membership does not
--     change in a host handover, so READY is kept.
--   * leave_room set the room to EXPIRED before abandoning its ACTIVE match. The room
--     trigger would then reject the leave. The match is now abandoned first.
--   * Legacy rows (EXPIRED room with an ACTIVE match) are set to ABANDONED, and the
--     change is audited. No match, result, or room history row is deleted.
--
-- Expiry policy (explicit, "Option A"):
--   * CREATED, WAITING and READY rooms, and PLAYING rooms with no ACTIVE match, expire
--     after 30 minutes without activity.
--   * A PLAYING room with an ACTIVE match is never expired by the sweep. The game ends
--     by play (COMPLETED) or by leave_room (match ABANDONED). If both players leave their
--     device without leaving the room, the room stays PLAYING until a player calls
--     leave_room. This is a known consequence, not an accident.
--   * COMPLETED and EXPIRED rooms, matches and match_results are never modified by the sweep.
--
-- Single transaction. Any failed post-condition rolls the whole migration back.

begin;

lock table public.rooms, public.matches in share row exclusive mode;

-- ---------------------------------------------------------------------
-- Audit of expirations and legacy repairs. Service-only.
-- ---------------------------------------------------------------------
create table public.room_expiry_audit (
  id bigint generated always as identity primary key,
  recorded_at timestamptz not null default pg_catalog.now(),
  room_id uuid not null,
  room_status_before text not null,
  match_id uuid,
  match_status_before text,
  match_current_turn_before uuid,
  match_ended_at_before timestamptz,
  reason text not null,
  constraint room_expiry_audit_reason_valid check (
    reason in ('ROOM_INACTIVE', 'LEGACY_EXPIRED_WITH_ACTIVE_MATCH')
  )
);

comment on table public.room_expiry_audit is
  'Service-only audit of room expirations and legacy match repairs.';

alter table public.room_expiry_audit enable row level security;
revoke all on public.room_expiry_audit from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- expire_stale_rooms(): called by create_room and join_room. Returns the count expired.
-- Rooms are locked with SKIP LOCKED, so the sweep never waits for another transaction.
-- ---------------------------------------------------------------------
create or replace function public.expire_stale_rooms()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_room record;
  v_status text;
  v_last_activity timestamptz;
  v_expired integer := 0;
begin
  for v_room in
    select r.id
    from public.rooms r
    where r.status in ('CREATED', 'WAITING', 'READY', 'PLAYING')
      and r.last_activity_at < pg_catalog.now() - interval '30 minutes'
    order by r.id
    for update of r skip locked
  loop
    -- Option A: an ACTIVE match protects its room from expiry, whatever the idle time.
    if exists (
      select 1 from public.matches m
      where m.room_id = v_room.id and m.status = 'ACTIVE'
    ) then
      continue;
    end if;

    -- Re-read under the row lock. The room may have changed since the cursor fetched it.
    select r.status, r.last_activity_at
    into v_status, v_last_activity
    from public.rooms r
    where r.id = v_room.id;

    if v_status not in ('CREATED', 'WAITING', 'READY', 'PLAYING')
       or v_last_activity >= pg_catalog.now() - interval '30 minutes' then
      continue;
    end if;

    insert into public.room_expiry_audit (room_id, room_status_before, reason)
    values (v_room.id, v_status, 'ROOM_INACTIVE');

    update public.rooms
    set status = 'EXPIRED'
    where id = v_room.id;

    perform realtime.send(
      pg_catalog.jsonb_build_object(
        'type', 'room_expired',
        'roomId', v_room.id,
        'reason', 'ROOM_INACTIVE'
      ),
      'room_event',
      'room:' || v_room.id::text,
      true
    );

    v_expired := v_expired + 1;
  end loop;

  return v_expired;
end;
$$;

revoke all on function public.expire_stale_rooms() from public, anon, authenticated;
grant execute on function public.expire_stale_rooms() to service_role;

-- ---------------------------------------------------------------------
-- heartbeat_room(): locks the room before reading its status. Returns ROOM_EXPIRED
-- for an expired room and never revives one. Refreshes the player's last_seen_at,
-- runs host recovery, and refreshes room activity only in the pre-game lobby.
-- ---------------------------------------------------------------------
create or replace function public.heartbeat_room(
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
  v_room_status text;
  v_is_member boolean;
begin
  select rooms.status, true
  into v_room_status, v_is_member
  from public.room_players
  join public.rooms on rooms.id = room_players.room_id
  where room_players.room_id = p_room_id
    and room_players.player_id = p_player_id
  for update of rooms;

  if not coalesce(v_is_member, false) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_MEMBER');
  end if;

  if v_room_status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  update public.players
  set last_seen_at = pg_catalog.now()
  where id = p_player_id;

  -- Host recovery (45-second grace). It runs after last_seen_at is refreshed, so the
  -- caller is never a stale candidate. It takes the same room lock we already hold.
  perform public.recover_stale_room_host(p_room_id, p_player_id);

  update public.room_players
  set connection_status = 'online'
  where room_id = p_room_id and player_id = p_player_id;

  if v_room_status in ('CREATED', 'WAITING', 'READY') then
    update public.rooms
    set last_activity_at = pg_catalog.now()
    where id = p_room_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'room', public.room_payload(p_room_id)
  );
end;
$$;

revoke all on function public.heartbeat_room(uuid, uuid) from public, anon, authenticated;
grant execute on function public.heartbeat_room(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------
-- Legacy repair: an ACTIVE match attached to an EXPIRED room. Set the match to
-- ABANDONED (the same end state as leave_room), audit the prior state, and keep
-- all rows. Nothing is deleted.
-- ---------------------------------------------------------------------
with legacy as (
  select m.id as match_id, r.id as room_id, m.current_turn, m.ended_at
  from public.matches m
  join public.rooms r on r.id = m.room_id
  where r.status = 'EXPIRED' and m.status = 'ACTIVE'
  for update of m
),
audited as (
  insert into public.room_expiry_audit (
    room_id, room_status_before, match_id, match_status_before,
    match_current_turn_before, match_ended_at_before, reason
  )
  select l.room_id, 'EXPIRED', l.match_id, 'ACTIVE',
    l.current_turn, l.ended_at, 'LEGACY_EXPIRED_WITH_ACTIVE_MATCH'
  from legacy l
  returning match_id
)
update public.matches m
set status = 'ABANDONED', ended_at = pg_catalog.now(), current_turn = null
from legacy l
where m.id = l.match_id and m.status = 'ACTIVE';

-- ---------------------------------------------------------------------
-- Invariant triggers. These hold even if a future function forgets the rule.
-- ---------------------------------------------------------------------
create or replace function public.room_guard_active_match_on_expire()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'EXPIRED'
     and old.status is distinct from 'EXPIRED'
     and exists (
       select 1 from public.matches m
       where m.room_id = new.id and m.status = 'ACTIVE'
     ) then
    raise exception 'room % has an ACTIVE match and cannot expire', new.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create or replace function public.match_guard_expired_room_on_activate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'ACTIVE'
     and (tg_op = 'INSERT' or old.status is distinct from 'ACTIVE')
     and exists (
       select 1 from public.rooms r
       where r.id = new.room_id and r.status = 'EXPIRED'
     ) then
    raise exception 'match % cannot be ACTIVE in an EXPIRED room', new.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.room_guard_active_match_on_expire()
  from public, anon, authenticated, service_role;
revoke all on function public.match_guard_expired_room_on_activate()
  from public, anon, authenticated, service_role;

create trigger rooms_guard_active_match_on_expire
  before update of status on public.rooms
  for each row execute function public.room_guard_active_match_on_expire();

create trigger matches_guard_expired_room_on_activate
  before insert or update of status on public.matches
  for each row execute function public.match_guard_expired_room_on_activate();

-- ---------------------------------------------------------------------
-- Lock-order corrections. Function bodies are the existing definitions, changed only
-- in lock order and, for make_match_move, an EXPIRED-room check.
-- ---------------------------------------------------------------------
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
  v_room public.rooms%rowtype;
  v_room_id uuid;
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

  -- Lock order is always room, then match. Every operation that changes a room
  -- takes the room lock first (create_match_for_room, leave_room, heartbeat_room,
  -- expire_stale_rooms), so these functions cannot deadlock with each other.
  select matches.room_id
  into v_room_id
  from public.matches
  where matches.id = p_match_id;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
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

create or replace function public.request_match_rematch(
  p_match_id uuid,
  p_player_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_room_id uuid;
  v_room public.rooms%rowtype;
  v_requester_id uuid;
  v_player_x_id uuid;
begin
  -- Lock order is always room, then match. Every operation that changes a room
  -- takes the room lock first (create_match_for_room, leave_room, heartbeat_room,
  -- expire_stale_rooms), so these functions cannot deadlock with each other.
  select matches.room_id
  into v_room_id
  from public.matches
  where matches.id = p_match_id;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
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
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'NOT_A_PARTICIPANT'
    );
  end if;

  if v_match.status <> 'COMPLETED' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_match.room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  if v_room.current_match_id is distinct from p_match_id then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  if not exists (
    select 1
    from public.room_players
    where room_id = v_room.id
      and player_id in (v_match.player_x_id, v_match.player_o_id)
    group by room_id
    having pg_catalog.count(*) = 2
  ) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  insert into public.match_rematch_requests (match_id, requester_id)
  values (p_match_id, p_player_id)
  on conflict (match_id) do nothing;

  select requester_id
  into v_requester_id
  from public.match_rematch_requests
  where match_id = p_match_id;

  -- The winner starts as O next round; on a draw, X keeps the first move.
  v_player_x_id := case
    when v_match.winner_id = v_match.player_x_id then v_match.player_o_id
    when v_match.winner_id = v_match.player_o_id then v_match.player_x_id
    else v_match.player_x_id
  end;

  if v_requester_id = p_player_id then
    perform realtime.send(
      pg_catalog.jsonb_build_object(
        'type', 'rematch_requested',
        'roomId', v_room.id,
        'matchId', p_match_id,
        'playerId', p_player_id,
        'nextPlayerXId', v_player_x_id
      ),
      'room_event',
      'room:' || v_room.id::text,
      true
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'rematchRequested', true,
    'requestedBy', v_requester_id,
    'nextPlayerXId', v_player_x_id
  );
end;
$$;

create or replace function public.accept_match_rematch(
  p_match_id uuid,
  p_player_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_room_id uuid;
  v_room public.rooms%rowtype;
  v_request public.match_rematch_requests%rowtype;
  v_new_match_id uuid;
  v_player_x_id uuid;
  v_player_o_id uuid;
begin
  -- Lock order is always room, then match. Every operation that changes a room
  -- takes the room lock first (create_match_for_room, leave_room, heartbeat_room,
  -- expire_stale_rooms), so these functions cannot deadlock with each other.
  select matches.room_id
  into v_room_id
  from public.matches
  where matches.id = p_match_id;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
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
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'NOT_A_PARTICIPANT'
    );
  end if;

  if v_match.status <> 'COMPLETED' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  select *
  into v_room
  from public.rooms
  where id = v_match.room_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  if v_room.current_match_id is distinct from p_match_id then
    if v_room.current_match_id is not null and v_room.status = 'PLAYING' then
      return pg_catalog.jsonb_build_object(
        'ok', true,
        'alreadyStarted', true,
        'room', public.room_payload(v_room.id),
        'match', public.match_payload(v_room.current_match_id)
      );
    end if;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  if v_room.status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  if not exists (
    select 1
    from public.room_players
    where room_id = v_room.id
      and player_id in (v_match.player_x_id, v_match.player_o_id)
    group by room_id
    having pg_catalog.count(*) = 2
  ) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  select *
  into v_request
  from public.match_rematch_requests
  where match_id = p_match_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_REQUESTED'
    );
  end if;

  if v_request.requester_id = p_player_id then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_OWN_REQUEST'
    );
  end if;

  if v_request.requester_id not in (v_match.player_x_id, v_match.player_o_id) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'REMATCH_NOT_AVAILABLE'
    );
  end if;

  -- The winner starts as O next round; on a draw, X keeps the first move.
  v_player_x_id := case
    when v_match.winner_id = v_match.player_x_id then v_match.player_o_id
    when v_match.winner_id = v_match.player_o_id then v_match.player_x_id
    else v_match.player_x_id
  end;
  v_player_o_id := case
    when v_player_x_id = v_match.player_x_id then v_match.player_o_id
    else v_match.player_x_id
  end;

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
    v_room.id,
    'tic-tac-toe',
    v_player_x_id,
    v_player_o_id,
    'ACTIVE',
    '[null,null,null,null,null,null,null,null,null]'::jsonb,
    v_player_x_id,
    0
  )
  returning id into v_new_match_id;

  delete from public.match_rematch_requests
  where match_id = p_match_id;

  update public.rooms
  set
    status = 'PLAYING',
    current_match_id = v_new_match_id,
    last_activity_at = pg_catalog.now()
  where id = v_room.id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'game_started',
      'roomId', v_room.id,
      'matchId', v_new_match_id,
      'playerXId', v_player_x_id,
      'playerOId', v_player_o_id,
      'stateVersion', 0,
      'rematch', true
    ),
    'room_event',
    'room:' || v_room.id::text,
    true
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'alreadyStarted', false,
    'room', public.room_payload(v_room.id),
    'match', public.match_payload(v_new_match_id)
  );
end;
$$;

create or replace function public.recover_stale_room_host(
  p_room_id uuid,
  p_player_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_current_host uuid;
  v_host_last_seen timestamptz;
  v_is_member boolean;
  v_new_host uuid;
begin
  select rooms.host_id, host_player.last_seen_at
  into v_current_host, v_host_last_seen
  from public.rooms
  join public.players as host_player on host_player.id = rooms.host_id
  where rooms.id = p_room_id
    and rooms.status not in ('COMPLETED', 'EXPIRED')
  for update of rooms;

  if not found then return false; end if;

  select exists (
    select 1
    from public.room_players
    where room_id = p_room_id and player_id = p_player_id
  ) into v_is_member;

  if not v_is_member then return false; end if;
  if v_current_host = p_player_id then return false; end if;
  if v_host_last_seen >= pg_catalog.now() - interval '45 seconds' then
    return false;
  end if;

  select room_players.player_id
  into v_new_host
  from public.room_players
  join public.players on players.id = room_players.player_id
  where room_players.room_id = p_room_id
    and room_players.player_id <> v_current_host
    and players.last_seen_at >= pg_catalog.now() - interval '45 seconds'
  order by room_players.joined_at asc, room_players.player_id asc
  limit 1;

  if v_new_host is null then return false; end if;

  update public.rooms
  set
    host_id = v_new_host,
    last_activity_at = pg_catalog.now()
  where id = p_room_id and host_id = v_current_host;

  update public.room_players
  set role = case
    when player_id = v_new_host then 'host'
    when player_id = v_current_host then 'player'
    else role
  end
  where room_id = p_room_id;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'type', 'host_changed',
      'roomId', p_room_id,
      'playerId', v_new_host,
      'previousHostId', v_current_host
    ),
    'room_event',
    'room:' || p_room_id::text,
    true
  );

  return true;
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

  -- Abandon ACTIVE matches before the room changes state. The room trigger refuses
  -- to expire a room that still has an ACTIVE match.
  update public.matches
  set status = 'ABANDONED', ended_at = pg_catalog.now(), current_turn = null
  where room_id = p_room_id and status = 'ACTIVE';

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


-- ---------------------------------------------------------------------
-- Post-conditions. Any failure aborts the whole migration.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
    from public.rooms r
    join public.matches m on m.room_id = r.id
    where r.status = 'EXPIRED' and m.status = 'ACTIVE'
  ) then
    raise exception 'room_lifecycle_integrity: EXPIRED room still has an ACTIVE match';
  end if;

  if (select count(*) from pg_trigger t
      where t.tgname in ('rooms_guard_active_match_on_expire', 'matches_guard_expired_room_on_activate')
        and not t.tgisinternal) <> 2 then
    raise exception 'room_lifecycle_integrity: invariant triggers are missing';
  end if;

  if has_table_privilege('anon', 'public.room_expiry_audit', 'SELECT')
     or has_table_privilege('authenticated', 'public.room_expiry_audit', 'SELECT')
     or has_table_privilege('service_role', 'public.room_expiry_audit', 'SELECT') then
    raise exception 'room_lifecycle_integrity: audit table is readable by a client role';
  end if;

  if has_function_privilege('anon', 'public.expire_stale_rooms()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.expire_stale_rooms()', 'EXECUTE') then
    raise exception 'room_lifecycle_integrity: expire_stale_rooms is executable by a client role';
  end if;

  if has_function_privilege('anon', 'public.heartbeat_room(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.heartbeat_room(uuid,uuid)', 'EXECUTE') then
    raise exception 'room_lifecycle_integrity: heartbeat_room is executable by a client role';
  end if;
end;
$$;

commit;
