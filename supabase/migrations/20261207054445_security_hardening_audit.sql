-- Security hardening from the audit (applied to TEST as 20261207054445).

-- 1. Profile photo: the client cannot write avatar_path directly (no column grant),
--    so the photo save failed after the file upload. Owner-checked RPC instead.
create or replace function public.set_avatar_path(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  -- Only the caller's own avatar file (the client always uses <uid>/avatar.jpg).
  if p_path is distinct from (me::text || '/avatar.jpg') then
    raise exception 'invalid_avatar_path' using errcode = '22023';
  end if;
  update public.players set avatar_path = p_path where id = me;
  if not found then raise exception 'player_not_found' using errcode = 'P0002'; end if;
end;
$$;

revoke execute on function public.set_avatar_path(text) from public, anon;
grant execute on function public.set_avatar_path(text) to authenticated, service_role;

-- 2. Avatars bucket: enforce the promised limits (150 KB, image types only).
update storage.buckets
set file_size_limit = 153600,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'avatars';

-- 3. Direct messages deleted "for me" must stay hidden in table reads too (not only in the RPC).
drop policy if exists direct_messages_participants_read on public.direct_messages;
create policy direct_messages_participants_read on public.direct_messages
  for select to authenticated
  using (
    (sender_id = (select auth.uid()) and not hidden_for_sender)
    or (recipient_id = (select auth.uid()) and not hidden_for_recipient)
  );

-- 4. Clients never insert player rows (signup runs through complete-signup with the service role).
drop policy if exists "players can create their own temporary identity" on public.players;
revoke insert on public.players from authenticated, anon;

-- 5. Trigger functions are not callable through the API.
revoke execute on function public.players_guard_username() from public, anon, authenticated;
revoke execute on function public.clear_room_chat_on_match_end() from public, anon, authenticated;
