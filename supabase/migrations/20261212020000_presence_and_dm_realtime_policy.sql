-- Presence heartbeat, friend list with online data, and realtime access for friend DM topics.
-- Already applied to TEST as migration "presence_and_dm_realtime_policy". This file records the same SQL.

-- Heartbeat: the client calls this every 60 seconds while signed in.
create or replace function public.touch_presence()
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  update public.players set last_seen_at = now() where id = auth.uid();
end;
$function$;

revoke all on function public.touch_presence() from public, anon;
grant execute on function public.touch_presence() to authenticated, service_role;

-- Friend list with username, display name, avatar and last_seen_at (online = seen in the last 2 minutes).
drop function if exists public.list_friendships();
create function public.list_friendships()
returns table(
  friendship_id uuid,
  other_id uuid,
  username text,
  display_name text,
  avatar_path text,
  last_seen_at timestamptz,
  status text,
  direction text
)
language sql
stable
security definer
set search_path to ''
as $function$
  select f.id, o.id, o.username, o.display_name, o.avatar_path, o.last_seen_at, f.status,
    case when f.requester_id = auth.uid() then 'outgoing' else 'incoming' end
  from public.friendships f
  join public.players o on o.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where auth.uid() is not null and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
  order by f.status, o.username_key;
$function$;

revoke all on function public.list_friendships() from public, anon;
grant execute on function public.list_friendships() to authenticated, service_role;

-- A DM topic is "dm:<uuid_lo>:<uuid_hi>". Only the two friends with an accepted friendship may use it.
create or replace function public.can_use_dm_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  parts text[];
  u1 uuid;
  u2 uuid;
  me uuid := auth.uid();
begin
  if me is null or p_topic is null then return false; end if;
  if p_topic !~ '^dm:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  parts := string_to_array(p_topic, ':');
  u1 := parts[2]::uuid;
  u2 := parts[3]::uuid;
  if u1 >= u2 then return false; end if;
  if me <> u1 and me <> u2 then return false; end if;
  return exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and f.requester_id in (u1, u2)
      and f.addressee_id in (u1, u2)
  );
end;
$function$;

revoke all on function public.can_use_dm_topic(text) from public, anon;
grant execute on function public.can_use_dm_topic(text) to authenticated, service_role;

-- Realtime private channels: only friends can subscribe to and send on a DM topic.
drop policy if exists dm_topic_read on realtime.messages;
create policy dm_topic_read on realtime.messages
  for select to authenticated
  using (public.can_use_dm_topic((select realtime.topic())));

drop policy if exists dm_topic_write on realtime.messages;
create policy dm_topic_write on realtime.messages
  for insert to authenticated
  with check (public.can_use_dm_topic((select realtime.topic())));
