-- Apply least-privilege execution to BuddyPlay helper functions.
-- The board validator is only needed by trusted database/server operations.
-- RLS helper functions are needed by authenticated policy evaluation only.

begin;

revoke all on function public.is_valid_tic_tac_toe_board(jsonb)
  from public, anon, authenticated;

grant execute on function public.is_valid_tic_tac_toe_board(jsonb)
  to service_role;

revoke all on function public.is_room_member(uuid)
  from public, anon;
revoke all on function public.shares_room_with(uuid)
  from public, anon;
revoke all on function public.is_match_participant(uuid)
  from public, anon;

grant execute on function public.is_room_member(uuid)
  to authenticated, service_role;
grant execute on function public.shares_room_with(uuid)
  to authenticated, service_role;
grant execute on function public.is_match_participant(uuid)
  to authenticated, service_role;

commit;