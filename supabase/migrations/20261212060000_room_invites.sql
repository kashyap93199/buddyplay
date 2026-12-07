-- Game invites: a room member invites an accepted friend to the room.
-- Accepting returns the room code; the client then joins with the existing joinRoom flow.
-- No direct table access for clients: everything goes through the functions below.

create table if not exists public.room_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  from_player_id uuid not null references public.players (id) on delete cascade,
  to_player_id uuid not null references public.players (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  expires_at timestamptz not null default now() + interval '30 minutes',
  check (from_player_id <> to_player_id)
);

-- One pending invite per room and friend.
create unique index if not exists room_invites_one_pending
  on public.room_invites (room_id, to_player_id) where status = 'pending';
create index if not exists room_invites_to_idx on public.room_invites (to_player_id, status);
create index if not exists room_invites_from_idx on public.room_invites (from_player_id, created_at);

alter table public.room_invites enable row level security;
revoke all on public.room_invites from anon, authenticated;

-- Send an invite. Returns the id. A pending invite that is still valid is returned as is.
create or replace function public.send_room_invite(p_room_id uuid, p_friend_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_status text;
  v_id uuid;
  v_recent integer;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if p_friend_id is null or p_friend_id = me then raise exception 'invalid_friend' using errcode = '22023'; end if;

  select r.status into v_status from public.rooms r where r.id = p_room_id;
  if not found then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.room_players rp where rp.room_id = p_room_id and rp.player_id = me) then
    raise exception 'not_in_room' using errcode = '42501';
  end if;
  if v_status not in ('CREATED', 'WAITING', 'READY') then
    raise exception 'room_not_open' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = me and f.addressee_id = p_friend_id)
        or (f.requester_id = p_friend_id and f.addressee_id = me))
  ) then
    raise exception 'not_friends' using errcode = '42501';
  end if;

  if exists (select 1 from public.room_players rp where rp.room_id = p_room_id and rp.player_id = p_friend_id) then
    raise exception 'already_in_room' using errcode = '22023';
  end if;

  -- Old pending invites that expired must not block a new one (the unique index is on pending rows).
  update public.room_invites
  set status = 'cancelled', responded_at = now()
  where room_id = p_room_id and to_player_id = p_friend_id and status = 'pending' and expires_at <= now();

  select i.id into v_id
  from public.room_invites i
  where i.room_id = p_room_id and i.to_player_id = p_friend_id and i.status = 'pending';
  if v_id is not null then return v_id; end if;

  select count(*) into v_recent
  from public.room_invites i
  where i.from_player_id = me and i.created_at > now() - interval '10 minutes';
  if v_recent >= 10 then raise exception 'rate_limited' using errcode = '53400'; end if;

  insert into public.room_invites (room_id, from_player_id, to_player_id)
  values (p_room_id, me, p_friend_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- Invites for me (incoming), and my sent invites for one room (outgoing, when p_room_id is given).
create or replace function public.list_room_invites(p_room_id uuid default null)
returns table(
  id uuid,
  room_id uuid,
  room_code text,
  game_id text,
  direction text,
  other_id uuid,
  other_name text,
  other_avatar_path text,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.room_id, r.code::text, r.game_id::text, 'incoming'::text,
         p.id, p.display_name, p.avatar_path, i.expires_at
  from public.room_invites i
  join public.rooms r on r.id = i.room_id
  join public.players p on p.id = i.from_player_id
  where auth.uid() is not null
    and i.to_player_id = auth.uid()
    and i.status = 'pending'
    and i.expires_at > now()
    and r.status in ('CREATED', 'WAITING', 'READY')
  union all
  select i.id, i.room_id, r.code::text, r.game_id::text, 'outgoing'::text,
         p.id, p.display_name, p.avatar_path, i.expires_at
  from public.room_invites i
  join public.rooms r on r.id = i.room_id
  join public.players p on p.id = i.to_player_id
  where auth.uid() is not null
    and p_room_id is not null
    and i.room_id = p_room_id
    and i.from_player_id = auth.uid()
    and i.status = 'pending'
    and i.expires_at > now();
$$;

-- Accept returns the room code (the client then joins through the normal room flow).
-- Decline returns null. Errors do not change any row (a raise would roll the status change back).
create or replace function public.respond_room_invite(p_id uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_room uuid;
  v_expires timestamptz;
  v_code text;
  v_status text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;

  select i.room_id, i.expires_at into v_room, v_expires
  from public.room_invites i
  where i.id = p_id and i.to_player_id = me and i.status = 'pending'
  for update;
  if not found then raise exception 'invite_not_found' using errcode = 'P0002'; end if;
  if v_expires <= now() then raise exception 'invite_expired' using errcode = '22023'; end if;

  select r.code, r.status into v_code, v_status from public.rooms r where r.id = v_room;
  if p_accept is not true then
    update public.room_invites set status = 'declined', responded_at = now() where id = p_id;
    return null;
  end if;
  if v_status not in ('CREATED', 'WAITING', 'READY') then
    raise exception 'room_not_open' using errcode = '22023';
  end if;

  update public.room_invites set status = 'accepted', responded_at = now() where id = p_id;
  return v_code;
end;
$$;

revoke execute on function public.send_room_invite(uuid, uuid) from public, anon;
revoke execute on function public.list_room_invites(uuid) from public, anon;
revoke execute on function public.respond_room_invite(uuid, boolean) from public, anon;
grant execute on function public.send_room_invite(uuid, uuid) to authenticated, service_role;
grant execute on function public.list_room_invites(uuid) to authenticated, service_role;
grant execute on function public.respond_room_invite(uuid, boolean) to authenticated, service_role;
