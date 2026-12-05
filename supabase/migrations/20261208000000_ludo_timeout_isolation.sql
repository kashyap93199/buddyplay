-- BuddyPlay Ludo: one bad match must not block the timeout scheduler for every other match.
--
-- Why: ludo_process_due_timeouts ran every due match in one loop. If one match raised an error
-- (for example a board that no longer passes is_valid_match_board after a rule change), the
-- whole call rolled back, so no overdue match in any room was ever processed again.
-- Seen on TEST: a match from before the 51-cell route held tokens at 57 and blocked the queue.
--
-- Fix: each match is handled in its own sub-transaction. A failing match is skipped and a
-- WARNING is logged with its id. The other matches still time out on schedule.
-- Only ludo_process_due_timeouts changes. Everything else stays as it is.

create or replace function public.ludo_process_due_timeouts()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_n integer := 0;
begin
  for v_id in
    select m.id
    from public.matches as m
    where m.game_id = 'ludo'
      and m.status = 'ACTIVE'
      and m.turn_deadline <= pg_catalog.now()
    order by m.turn_deadline
    limit 50
  loop
    begin
      if (public.ludo_timeout_action(v_id) ->> 'ok')::boolean then
        v_n := v_n + 1;
      end if;
    exception when others then
      raise warning 'ludo timeout skipped for match %: %', v_id, sqlerrm;
    end;
  end loop;
  return v_n;
end;
$function$;
