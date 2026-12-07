-- Accounts (username + password + security question), friends, avatars.
-- Guest/anonymous play is replaced by real accounts. Email is stored in auth.users
-- (email confirmation is off; email is unique there). Security answers are hashed.

-- 1. Username and avatar on players ------------------------------------------
alter table public.players
  add column if not exists username text,
  add column if not exists username_key text,
  add column if not exists avatar_path text;

alter table public.players drop constraint if exists players_username_format;
alter table public.players add constraint players_username_format
  check (username_key is null or username_key ~ '^[a-z0-9_]{3,20}$');

create unique index if not exists players_username_key_uniq on public.players (username_key);

create or replace function public.players_guard_username()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Username is set once (null -> value allowed), then never changes.
  if old.username is not null and (
       new.username is distinct from old.username
    or new.username_key is distinct from old.username_key) then
    raise exception 'username_immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists players_guard_username on public.players;
create trigger players_guard_username
  before update on public.players
  for each row execute function public.players_guard_username();

-- 2. Private security answer data (no client access) ------------------------
create table if not exists public.account_secrets (
  user_id uuid primary key references public.players (id) on delete cascade,
  security_question text not null check (char_length(security_question) between 8 and 120),
  answer_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.account_secrets enable row level security;
revoke all on public.account_secrets from anon, authenticated;

-- 3. Friendships ------------------------------------------------------------
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.players (id) on delete cascade,
  addressee_id uuid not null references public.players (id) on delete cascade,
  status text not null check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friendships_not_self check (requester_id <> addressee_id)
);

create unique index if not exists friendships_pair_uniq
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_addressee_idx on public.friendships (addressee_id, status);
create index if not exists friendships_requester_idx on public.friendships (requester_id, created_at);

alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;
grant select on public.friendships to authenticated;

drop policy if exists friendships_read_own on public.friendships;
create policy friendships_read_own on public.friendships
  for select to authenticated
  using (requester_id = (select auth.uid()) or addressee_id = (select auth.uid()));

-- 4. Friend RPCs (writes go only through these) -----------------------------
create or replace function public.username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.players where username_key = lower(trim(p_username))
  );
$$;

create or replace function public.find_player_by_username(p_username text)
returns table (id uuid, username text, display_name text, avatar_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.avatar_path
  from public.players p
  where auth.uid() is not null
    and p.username_key = lower(trim(p_username));
$$;

create or replace function public.send_friend_request(p_username text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target uuid;
  recent integer;
  new_id uuid;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  select p.id into target from public.players p
  where p.username_key = lower(trim(p_username));
  if target is null then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  if target = me then
    raise exception 'self_request' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.friendships f
    where least(f.requester_id, f.addressee_id) = least(me, target)
      and greatest(f.requester_id, f.addressee_id) = greatest(me, target)
  ) then
    raise exception 'already_connected' using errcode = '23505';
  end if;

  select count(*) into recent from public.friendships f
  where f.requester_id = me and f.created_at > now() - interval '1 hour';
  if recent >= 20 then
    raise exception 'rate_limited' using errcode = '53400';
  end if;

  insert into public.friendships (requester_id, addressee_id, status)
  values (me, target, 'pending')
  returning id into new_id;

  return new_id;
end;
$$;

create or replace function public.respond_friend_request(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  if p_accept then
    update public.friendships
    set status = 'accepted', responded_at = now()
    where id = p_id and addressee_id = me and status = 'pending';
  else
    delete from public.friendships
    where id = p_id and addressee_id = me and status = 'pending';
  end if;

  if not found then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.remove_friendship(p_other uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  delete from public.friendships f
  where least(f.requester_id, f.addressee_id) = least(me, p_other)
    and greatest(f.requester_id, f.addressee_id) = greatest(me, p_other);
end;
$$;

create or replace function public.list_friendships()
returns table (
  friendship_id uuid,
  other_id uuid,
  username text,
  display_name text,
  avatar_path text,
  status text,
  direction text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    f.id,
    o.id,
    o.username,
    o.display_name,
    o.avatar_path,
    f.status,
    case when f.requester_id = auth.uid() then 'outgoing' else 'incoming' end
  from public.friendships f
  join public.players o
    on o.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where auth.uid() is not null
    and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
  order by f.status, o.username_key;
$$;

revoke execute on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

revoke execute on function public.find_player_by_username(text) from public, anon;
grant execute on function public.find_player_by_username(text) to authenticated;

revoke execute on function public.send_friend_request(text) from public, anon;
revoke execute on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke execute on function public.remove_friendship(uuid) from public, anon;
revoke execute on function public.list_friendships() from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friendship(uuid) to authenticated;
grant execute on function public.list_friendships() to authenticated;

-- 5. Service-only account helpers (called by edge functions) -----------------
create or replace function public.account_create_profile(
  p_user_id uuid,
  p_username text,
  p_display_name text,
  p_question text,
  p_answer text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.players (id, display_name, username, username_key)
  values (p_user_id, p_display_name, p_username, lower(p_username))
  on conflict (id) do update
    set display_name = excluded.display_name,
        username = excluded.username,
        username_key = excluded.username_key;

  insert into public.account_secrets (user_id, security_question, answer_hash)
  values (
    p_user_id,
    p_question,
    extensions.crypt(lower(regexp_replace(trim(p_answer), '\s+', ' ', 'g')), extensions.gen_salt('bf', 10))
  )
  on conflict (user_id) do update
    set security_question = excluded.security_question,
        answer_hash = excluded.answer_hash,
        failed_attempts = 0,
        locked_until = null,
        updated_at = now();
end;
$$;

create or replace function public.account_get_question(p_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.security_question
  from public.players p
  join public.account_secrets s on s.user_id = p.id
  where p.username_key = lower(trim(p_username));
$$;

-- Returns the user id when the answer matches. Locks the account after 5 wrong tries for 15 minutes.
create or replace function public.account_verify_answer(p_username text, p_answer text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_hash text;
  v_failed integer;
  v_locked timestamptz;
begin
  select p.id, s.answer_hash, s.failed_attempts, s.locked_until
    into v_user, v_hash, v_failed, v_locked
  from public.players p
  join public.account_secrets s on s.user_id = p.id
  where p.username_key = lower(trim(p_username));

  if v_user is null then
    raise exception 'invalid_answer' using errcode = '28000';
  end if;

  if v_locked is not null and v_locked > now() then
    raise exception 'locked' using errcode = '53400';
  end if;

  if extensions.crypt(lower(regexp_replace(trim(p_answer), '\s+', ' ', 'g')), v_hash) = v_hash then
    update public.account_secrets set failed_attempts = 0, locked_until = null, updated_at = now()
    where user_id = v_user;
    return v_user;
  end if;

  v_failed := v_failed + 1;
  if v_failed >= 5 then
    update public.account_secrets
    set failed_attempts = 0, locked_until = now() + interval '15 minutes', updated_at = now()
    where user_id = v_user;
    raise exception 'locked' using errcode = '53400';
  end if;

  update public.account_secrets set failed_attempts = v_failed, updated_at = now()
  where user_id = v_user;
  raise exception 'invalid_answer' using errcode = '28000';
end;
$$;

revoke execute on function public.account_create_profile(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.account_get_question(text) from public, anon, authenticated;
revoke execute on function public.account_verify_answer(text, text) from public, anon, authenticated;
grant execute on function public.account_create_profile(uuid, text, text, text, text) to service_role;
grant execute on function public.account_get_question(text) to service_role;
grant execute on function public.account_verify_answer(text, text) to service_role;

-- 6. Avatars bucket: 150 KB, JPEG only, each user writes only their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 153600, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
