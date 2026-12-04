-- Ludo seats are not readable by clients (match_seats has no SELECT policy).
-- This function lets a seated human read the full Ludo match payload (board, seats,
-- deadline). Anyone else gets NOT_A_PARTICIPANT. A taken-over player loses their
-- seat row link (player_id is cleared), so they are locked out here too.
create or replace function public.ludo_state(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not exists (
    select 1
    from public.match_seats as s
    where s.match_id = p_match_id
      and s.player_id = auth.uid()
      and s.seat_kind = 'HUMAN'
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_A_PARTICIPANT');
  end if;

  return public.ludo_match_payload(p_match_id) || pg_catalog.jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.ludo_state(uuid) from public, anon;
grant execute on function public.ludo_state(uuid) to authenticated;
