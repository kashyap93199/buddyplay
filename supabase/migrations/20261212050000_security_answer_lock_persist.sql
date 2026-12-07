-- Fix: account_verify_answer raised an exception on a wrong answer. In PL/pgSQL an exception
-- rolls back everything the function changed, so the failed-try counter and the 15-minute lock
-- were never saved. The brute-force limit did not work.
-- Now the function returns a result object and does not raise for wrong answers.
-- Result: {"ok": true, "user_id": "..."} or {"ok": false, "code": "invalid_answer" | "locked"}.

drop function if exists public.account_verify_answer(text, integer, text);

create function public.account_verify_answer(
  p_username text,
  p_question_id integer,
  p_answer text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_hash text;
  v_qid smallint;
  v_failed integer;
  v_locked timestamptz;
begin
  select p.id, s.answer_hash, s.question_id, s.failed_attempts, s.locked_until
    into v_user, v_hash, v_qid, v_failed, v_locked
  from public.players p
  join public.account_secrets s on s.user_id = p.id
  where p.username_key = lower(trim(p_username));

  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_answer');
  end if;

  if v_locked is not null and v_locked > now() then
    return jsonb_build_object('ok', false, 'code', 'locked');
  end if;

  if p_question_id = v_qid
     and extensions.crypt(lower(regexp_replace(trim(p_answer), '\s+', ' ', 'g')), v_hash) = v_hash then
    update public.account_secrets set failed_attempts = 0, locked_until = null, updated_at = now()
    where user_id = v_user;
    return jsonb_build_object('ok', true, 'user_id', v_user);
  end if;

  v_failed := v_failed + 1;
  if v_failed >= 5 then
    update public.account_secrets
    set failed_attempts = 0, locked_until = now() + interval '15 minutes', updated_at = now()
    where user_id = v_user;
    return jsonb_build_object('ok', false, 'code', 'locked');
  end if;

  update public.account_secrets set failed_attempts = v_failed, updated_at = now()
  where user_id = v_user;
  return jsonb_build_object('ok', false, 'code', 'invalid_answer');
end;
$$;

revoke execute on function public.account_verify_answer(text, integer, text) from public, anon, authenticated;
grant execute on function public.account_verify_answer(text, integer, text) to service_role;
