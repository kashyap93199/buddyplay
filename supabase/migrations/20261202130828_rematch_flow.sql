-- Same-room rematch handshake.
--
-- A completed match may be followed by a new match in the same room only
-- after one participant requests and the other participant accepts. Previous
-- matches and results remain immutable. The transient request row is used
-- only to prove two-party consent and is removed as soon as the rematch starts.

begin;

create table public.match_rematch_requests (
  match_id uuid primary key references public.matches (id) on delete cascade,
  requester_id uuid not null references public.players (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now()
);

alter table public.match_rematch_requests enable row level security;

revoke all on public.match_rematch_requests from public, anon, authenticated;
grant select, insert, update, delete on public.match_rematch_requests to service_role;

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
  v_room public.rooms%rowtype;
  v_requester_id uuid;
  v_player_x_id uuid;
begin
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
  v_room public.rooms%rowtype;
  v_request public.match_rematch_requests%rowtype;
  v_new_match_id uuid;
  v_player_x_id uuid;
  v_player_o_id uuid;
begin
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

-- Keep completed rooms available for the result/rematch handshake. The
-- member and expiry checks still protect this heartbeat path.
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
    and room_players.player_id = p_player_id;

  if not coalesce(v_is_member, false) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_MEMBER');
  end if;

  if v_room_status = 'EXPIRED' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ROOM_EXPIRED');
  end if;

  update public.room_players
  set connection_status = 'online'
  where room_id = p_room_id and player_id = p_player_id;

  update public.rooms
  set last_activity_at = pg_catalog.now()
  where id = p_room_id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'room', public.room_payload(p_room_id)
  );
end;
$$;

revoke all on function public.request_match_rematch(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.accept_match_rematch(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.request_match_rematch(uuid, uuid)
  to service_role;
grant execute on function public.accept_match_rematch(uuid, uuid)
  to service_role;

commit;
