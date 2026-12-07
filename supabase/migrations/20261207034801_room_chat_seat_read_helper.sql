-- Room chat read policy: check the seat through a SECURITY DEFINER helper.
-- The authenticated role cannot read match_seats (revoked in ludo_foundation),
-- so the direct subquery in the policy returned 403 for every reader.
create or replace function public.is_match_human_seat(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.match_seats ms
    where ms.match_id = p_match_id
      and ms.seat_kind = 'HUMAN'
      and ms.player_id = auth.uid()
  );
$$;

revoke execute on function public.is_match_human_seat(uuid) from public, anon;
grant execute on function public.is_match_human_seat(uuid) to authenticated;

drop policy if exists room_chat_messages_match_read on public.room_chat_messages;
create policy room_chat_messages_match_read on public.room_chat_messages
  for select to authenticated
  using (public.is_match_human_seat(room_chat_messages.match_id));
