-- Friend direct messages (live, edit 15 min, delete for me / for everyone,
-- delivered + seen ticks with a per-user receipts toggle, 300 chars, 5 msgs / 10 s,
-- auto-delete after 7 days) and Ludo match chat (real players only, cleared when the match ends).

-- 1. Receipts toggle --------------------------------------------------------
alter table public.players add column if not exists read_receipts boolean not null default true;

-- 2. Direct messages --------------------------------------------------------
create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.players (id) on delete cascade,
  recipient_id uuid not null references public.players (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  delivered_at timestamptz,
  seen_at timestamptz,
  hidden_for_sender boolean not null default false,
  hidden_for_recipient boolean not null default false,
  constraint direct_messages_not_self check (sender_id <> recipient_id)
);

create index if not exists direct_messages_pair_idx
  on public.direct_messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index if not exists direct_messages_recipient_idx on public.direct_messages (recipient_id, delivered_at);
create index if not exists direct_messages_created_idx on public.direct_messages (created_at);

alter table public.direct_messages enable row level security;
revoke all on public.direct_messages from anon, authenticated;
grant select on public.direct_messages to authenticated;

drop policy if exists direct_messages_participants_read on public.direct_messages;
create policy direct_messages_participants_read on public.direct_messages
  for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));

-- 3. Ludo room chat ---------------------------------------------------------
create table if not exists public.room_chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  match_id uuid not null references public.matches (id) on delete cascade,
  sender_id uuid not null references public.players (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);

create index if not exists room_chat_messages_match_idx on public.room_chat_messages (match_id, created_at);
create index if not exists room_chat_messages_sender_idx on public.room_chat_messages (sender_id, created_at);

alter table public.room_chat_messages enable row level security;
revoke all on public.room_chat_messages from anon, authenticated;
grant select on public.room_chat_messages to authenticated;

drop policy if exists room_chat_messages_match_read on public.room_chat_messages;
create policy room_chat_messages_match_read on public.room_chat_messages
  for select to authenticated
  using (exists (
    select 1 from public.match_seats ms
    where ms.match_id = room_chat_messages.match_id
      and ms.seat_kind = 'HUMAN'
      and ms.player_id = (select auth.uid())
  ));

-- Clear a match's chat as soon as the match is over (rematch and new rooms start empty).
create or replace function public.clear_room_chat_on_match_end()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('COMPLETED', 'ABANDONED') and old.status is distinct from new.status then
    delete from public.room_chat_messages where match_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists matches_clear_room_chat on public.matches;
create trigger matches_clear_room_chat
  after update of status on public.matches
  for each row execute function public.clear_room_chat_on_match_end();

-- 4. Direct message RPCs ----------------------------------------------------
create or replace function public.send_direct_message(p_recipient uuid, p_body text)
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
  if char_length(v_body) < 1 or char_length(v_body) > 300 then
    raise exception 'invalid_body' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and least(f.requester_id, f.addressee_id) = least(me, p_recipient)
      and greatest(f.requester_id, f.addressee_id) = greatest(me, p_recipient)
  ) then
    raise exception 'not_friends' using errcode = '42501';
  end if;

  select count(*) into recent from public.direct_messages m
  where m.sender_id = me and m.created_at > now() - interval '10 seconds';
  if recent >= 5 then raise exception 'rate_limited' using errcode = '53400'; end if;

  insert into public.direct_messages (sender_id, recipient_id, body)
  values (me, p_recipient, v_body)
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.edit_direct_message(p_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_body text := trim(coalesce(p_body, ''));
  msg public.direct_messages%rowtype;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 300 then
    raise exception 'invalid_body' using errcode = '22023';
  end if;

  select * into msg from public.direct_messages where id = p_id and sender_id = me;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if msg.created_at < now() - interval '15 minutes' then
    raise exception 'edit_window_closed' using errcode = '22023';
  end if;

  update public.direct_messages set body = v_body, edited_at = now() where id = p_id;
end;
$$;

create or replace function public.delete_direct_message(p_id uuid, p_scope text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  msg public.direct_messages%rowtype;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select * into msg from public.direct_messages where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if msg.sender_id <> me and msg.recipient_id <> me then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if p_scope = 'everyone' then
    if msg.sender_id <> me then raise exception 'not_allowed' using errcode = '42501'; end if;
    delete from public.direct_messages where id = p_id;
    return;
  end if;

  if p_scope <> 'me' then raise exception 'invalid_scope' using errcode = '22023'; end if;

  if msg.sender_id = me then
    update public.direct_messages set hidden_for_sender = true where id = p_id;
  else
    update public.direct_messages set hidden_for_recipient = true where id = p_id;
  end if;

  -- Hidden on both sides: remove the row.
  delete from public.direct_messages
  where id = p_id and hidden_for_sender and hidden_for_recipient;
end;
$$;

-- Marks messages from p_other as seen. Stored only when my receipts are on.
create or replace function public.mark_direct_messages_seen(p_other uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_receipts boolean;
  changed integer;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select read_receipts into my_receipts from public.players where id = me;
  if not coalesce(my_receipts, false) then return 0; end if;

  update public.direct_messages
  set seen_at = now(), delivered_at = coalesce(delivered_at, now())
  where sender_id = p_other and recipient_id = me
    and seen_at is null and not hidden_for_recipient;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

-- Returns the latest messages with one friend (oldest first). Marks incoming ones as delivered.
create or replace function public.list_direct_messages(
  p_other uuid,
  p_limit integer default 50,
  p_before timestamptz default null
)
returns table (
  id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  seen_at timestamptz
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
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and least(f.requester_id, f.addressee_id) = least(me, p_other)
      and greatest(f.requester_id, f.addressee_id) = greatest(me, p_other)
  ) then
    raise exception 'not_friends' using errcode = '42501';
  end if;

  select pl.read_receipts into my_receipts from public.players pl where pl.id = me;
  select pl.read_receipts into their_receipts from public.players pl where pl.id = p_other;

  update public.direct_messages m
  set delivered_at = now()
  where m.sender_id = p_other and m.recipient_id = me
    and m.delivered_at is null and not m.hidden_for_recipient;

  return query
  select * from (
    select
      m.id,
      m.sender_id,
      m.body,
      m.created_at,
      m.edited_at,
      m.delivered_at,
      case when coalesce(my_receipts, false) and coalesce(their_receipts, false) then m.seen_at end as seen_at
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

create or replace function public.set_read_receipts(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  update public.players set read_receipts = coalesce(p_enabled, true) where id = auth.uid();
end;
$$;

-- 5. Ludo room chat RPC -----------------------------------------------------
create or replace function public.send_room_chat_message(p_match_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_body text := trim(coalesce(p_body, ''));
  m public.matches%rowtype;
  recent integer;
  new_id uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 300 then
    raise exception 'invalid_body' using errcode = '22023';
  end if;

  select * into m from public.matches where id = p_match_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if m.status in ('COMPLETED', 'ABANDONED') then
    raise exception 'match_over' using errcode = '22023';
  end if;

  -- Only real (human) seats in this match can chat. Bots never can.
  if not exists (
    select 1 from public.match_seats ms
    where ms.match_id = p_match_id and ms.seat_kind = 'HUMAN' and ms.player_id = me
  ) then
    raise exception 'not_a_player' using errcode = '42501';
  end if;

  select count(*) into recent from public.room_chat_messages c
  where c.sender_id = me and c.created_at > now() - interval '10 seconds';
  if recent >= 5 then raise exception 'rate_limited' using errcode = '53400'; end if;

  insert into public.room_chat_messages (room_id, match_id, sender_id, body)
  values (m.room_id, p_match_id, me, v_body)
  returning id into new_id;
  return new_id;
end;
$$;

-- 6. Grants -----------------------------------------------------------------
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'send_direct_message(uuid, text)',
    'edit_direct_message(uuid, text)',
    'delete_direct_message(uuid, text)',
    'mark_direct_messages_seen(uuid)',
    'list_direct_messages(uuid, integer, timestamptz)',
    'set_read_receipts(boolean)',
    'send_room_chat_message(uuid, text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end;
$$;

-- 7. Realtime --------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'direct_messages') then
    alter publication supabase_realtime add table public.direct_messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'room_chat_messages') then
    alter publication supabase_realtime add table public.room_chat_messages;
  end if;
end;
$$;

-- 8. Auto-delete direct messages older than 7 days (hourly) -----------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'purge-old-direct-messages') then
    perform cron.unschedule('purge-old-direct-messages');
  end if;
end;
$$;

select cron.schedule(
  'purge-old-direct-messages',
  '17 * * * *',
  $$delete from public.direct_messages where created_at < now() - interval '7 days'$$
);
