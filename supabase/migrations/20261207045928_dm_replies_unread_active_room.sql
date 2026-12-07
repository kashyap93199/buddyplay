-- DM replies, unread notifications, active-room lookup, room chat sender names,
-- and a per-minute job that expires idle rooms (30 min without activity).

-- 1. DM replies -------------------------------------------------------------
alter table public.direct_messages
  add column if not exists reply_to_id uuid references public.direct_messages (id) on delete set null;

-- 2. Per-friend read marker (works even when read receipts are off) ----------
create table if not exists public.direct_message_reads (
  reader_id uuid not null references public.players (id) on delete cascade,
  other_id uuid not null references public.players (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (reader_id, other_id)
);
alter table public.direct_message_reads enable row level security;
revoke all on public.direct_message_reads from anon, authenticated;

create or replace function public.mark_direct_messages_read(p_other uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  insert into public.direct_message_reads (reader_id, other_id, read_at)
  values (me, p_other, pg_catalog.now())
  on conflict (reader_id, other_id) do update set read_at = excluded.read_at;
end;
$$;

create or replace function public.list_unread_direct_summary()
returns table (
  friend_id uuid,
  display_name text,
  unread_count integer,
  last_body text,
  last_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.sender_id,
    p.display_name,
    count(*)::integer,
    (array_agg(m.body order by m.created_at desc))[1],
    max(m.created_at)
  from public.direct_messages m
  join public.players p on p.id = m.sender_id
  left join public.direct_message_reads r
    on r.reader_id = m.recipient_id and r.other_id = m.sender_id
  where m.recipient_id = (select auth.uid())
    and not m.hidden_for_recipient
    and m.created_at > coalesce(r.read_at, '-infinity'::timestamptz)
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and least(f.requester_id, f.addressee_id) = least(m.sender_id, m.recipient_id)
        and greatest(f.requester_id, f.addressee_id) = greatest(m.sender_id, m.recipient_id)
    )
  group by m.sender_id, p.display_name
  order by max(m.created_at) desc;
$$;

-- 3. send_direct_message with optional reply -----------------------------------
drop function if exists public.send_direct_message(uuid, text);

create or replace function public.send_direct_message(p_recipient uuid, p_body text, p_reply_to uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_body text := trim(coalesce(p_body, ''));
  recent integer;
  new_id uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 300 then raise exception 'invalid_body' using errcode = '22023'; end if;
  if not exists (select 1 from public.friendships f where f.status = 'accepted' and least(f.requester_id, f.addressee_id) = least(me, p_recipient) and greatest(f.requester_id, f.addressee_id) = greatest(me, p_recipient)) then
    raise exception 'not_friends' using errcode = '42501';
  end if;
  if p_reply_to is not null and not exists (
    select 1 from public.direct_messages r
    where r.id = p_reply_to
      and least(r.sender_id, r.recipient_id) = least(me, p_recipient)
      and greatest(r.sender_id, r.recipient_id) = greatest(me, p_recipient)
  ) then
    raise exception 'invalid_reply' using errcode = '22023';
  end if;
  select count(*) into recent from public.direct_messages m where m.sender_id = me and m.created_at > now() - interval '10 seconds';
  if recent >= 5 then raise exception 'rate_limited' using errcode = '53400'; end if;
  insert into public.direct_messages (sender_id, recipient_id, body, reply_to_id)
  values (me, p_recipient, v_body, p_reply_to)
  returning id into new_id;
  return new_id;
end;
$$;

-- 4. list_direct_messages returns reply info ---------------------------------------
drop function if exists public.list_direct_messages(uuid, integer, timestamptz);

create or replace function public.list_direct_messages(p_other uuid, p_limit integer default 50, p_before timestamptz default null)
returns table (
  id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  seen_at timestamptz,
  reply_to_id uuid,
  reply_body text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_receipts boolean;
  their_receipts boolean;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not exists (select 1 from public.friendships f where f.status = 'accepted' and least(f.requester_id, f.addressee_id) = least(me, p_other) and greatest(f.requester_id, f.addressee_id) = greatest(me, p_other)) then
    raise exception 'not_friends' using errcode = '42501';
  end if;
  select pl.read_receipts into my_receipts from public.players pl where pl.id = me;
  select pl.read_receipts into their_receipts from public.players pl where pl.id = p_other;
  update public.direct_messages m set delivered_at = now()
  where m.sender_id = p_other and m.recipient_id = me and m.delivered_at is null and not m.hidden_for_recipient;
  return query
  select * from (
    select m.id, m.sender_id, m.body, m.created_at, m.edited_at, m.delivered_at,
      case when coalesce(my_receipts, false) and coalesce(their_receipts, false) then m.seen_at end as seen_at,
      m.reply_to_id,
      (select rm.body from public.direct_messages rm
        where rm.id = m.reply_to_id
          and not (rm.sender_id = me and rm.hidden_for_sender)
          and not (rm.recipient_id = me and rm.hidden_for_recipient)) as reply_body
    from public.direct_messages m
    where least(m.sender_id, m.recipient_id) = least(me, p_other)
      and greatest(m.sender_id, m.recipient_id) = greatest(me, p_other)
      and not (m.sender_id = me and m.hidden_for_sender)
      and not (m.recipient_id = me and m.hidden_for_recipient)
      and (p_before is null or m.created_at < p_before)
    order by m.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) latest
  order by latest.created_at asc;
end;
$$;

-- 5. Active room for the signed-in player --------------------------------------------
create or replace function public.my_active_room()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_room uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select r.id into v_room
  from public.room_players rp
  join public.rooms r on r.id = rp.room_id
  where rp.player_id = me
    and r.status not in ('COMPLETED', 'EXPIRED')
  order by r.created_at desc
  limit 1;
  if v_room is null then return null; end if;
  return public.room_payload(v_room);
end;
$$;

-- 6. Room chat with sender names -------------------------------------------------------
create or replace function public.list_room_chat(p_match_id uuid)
returns table (
  id uuid,
  sender_id uuid,
  sender_name text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not public.is_match_human_seat(p_match_id) then raise exception 'not_a_player' using errcode = '42501'; end if;
  return query
    select c.id, c.sender_id, coalesce(p.display_name, 'Player'), c.body, c.created_at
    from public.room_chat_messages c
    left join public.players p on p.id = c.sender_id
    where c.match_id = p_match_id
    order by c.created_at asc
    limit 200;
end;
$$;

-- 7. Grants ---------------------------------------------------------------------------
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'mark_direct_messages_read(uuid)',
    'list_unread_direct_summary()',
    'send_direct_message(uuid, text, uuid)',
    'list_direct_messages(uuid, integer, timestamptz)',
    'my_active_room()',
    'list_room_chat(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end;
$$;

-- 8. Expire idle rooms every minute (no ACTIVE match; 30 min without activity) -----------
select cron.schedule('expire-stale-rooms', '* * * * *', $$select public.expire_stale_rooms();$$);
