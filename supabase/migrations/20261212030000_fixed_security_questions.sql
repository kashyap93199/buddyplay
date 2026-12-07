-- Security questions are now one of 5 fixed questions (ids 1-5).
-- Signup: the user picks one question and types the answer.
-- Reset: the user picks the same question again and types the answer. The stored question is never sent to the client.
-- We store the id, not the text, so the wording can change in the app without touching data.
-- Applied on TEST as three steps (fixed_security_questions, security_question_args_integer,
-- security_answer_lock_persist). This file is the same end state. Args use integer because PostgREST sends JSON numbers as integer.

-- No accounts existed when this ran (TEST had 0 rows; PROD has no accounts feature yet).
alter table public.account_secrets drop column if exists security_question;
alter table public.account_secrets add column question_id smallint not null;
alter table public.account_secrets
  add constraint account_secrets_question_id_check check (question_id between 1 and 5);

-- Old helpers: the question text is no longer returned, so account_get_question goes away.
drop function if exists public.account_get_question(text);
drop function if exists public.account_create_profile(uuid, text, text, text, text);
drop function if exists public.account_create_profile(uuid, text, text, smallint, text);
drop function if exists public.account_verify_answer(text, text);
drop function if exists public.account_verify_answer(text, smallint, text);

create or replace function public.account_create_profile(
  p_user_id uuid,
  p_username text,
  p_display_name text,
  p_question_id integer,
  p_answer text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_question_id is null or p_question_id not between 1 and 5 then
    raise exception 'invalid_question' using errcode = '22023';
  end if;

  insert into public.players (id, display_name, username, username_key)
  values (p_user_id, p_display_name, p_username, lower(p_username))
  on conflict (id) do update
    set display_name = excluded.display_name,
        username = excluded.username,
        username_key = excluded.username_key;

  insert into public.account_secrets (user_id, question_id, answer_hash)
  values (
    p_user_id,
    p_question_id,
    extensions.crypt(lower(regexp_replace(trim(p_answer), '\s+', ' ', 'g')), extensions.gen_salt('bf', 10))
  )
  on conflict (user_id) do update
    set question_id = excluded.question_id,
        answer_hash = excluded.answer_hash,
        failed_attempts = 0,
        locked_until = null,
        updated_at = now();
end;
$$;

-- Returns jsonb, never raises for a counted failure. A raise would roll back the
-- failed_attempts update and the lock, so the counter would never move.
-- Result: {"ok": true, "user_id": "..."} or {"ok": false, "code": "invalid_answer" | "locked"}.
-- A wrong question counts as a wrong try, same error as a wrong answer.
-- An unknown username gets "invalid_answer" without counting, so usernames cannot be probed.
-- 5 wrong tries lock reset for 15 minutes.
create or replace function public.account_verify_answer(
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

revoke execute on function public.account_create_profile(uuid, text, text, integer, text) from public, anon, authenticated;
revoke execute on function public.account_verify_answer(text, integer, text) from public, anon, authenticated;
grant execute on function public.account_create_profile(uuid, text, text, integer, text) to service_role;
grant execute on function public.account_verify_answer(text, integer, text) to service_role;
