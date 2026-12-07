-- Follow-up to 20261212030000: the question id arguments are integer.
-- Postgres does not cast an integer argument to smallint implicitly, so calls with a plain
-- number (from the edge functions) would not match a smallint parameter.
-- The column stays smallint (1-5).

drop function if exists public.account_create_profile(uuid, text, text, smallint, text);
drop function if exists public.account_verify_answer(text, smallint, text);

create function public.account_create_profile(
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

create function public.account_verify_answer(
  p_username text,
  p_question_id integer,
  p_answer text
)
returns uuid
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
    raise exception 'invalid_answer' using errcode = '28000';
  end if;

  if v_locked is not null and v_locked > now() then
    raise exception 'locked' using errcode = '53400';
  end if;

  if p_question_id = v_qid
     and extensions.crypt(lower(regexp_replace(trim(p_answer), '\s+', ' ', 'g')), v_hash) = v_hash then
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

revoke execute on function public.account_create_profile(uuid, text, text, integer, text) from public, anon, authenticated;
revoke execute on function public.account_verify_answer(text, integer, text) from public, anon, authenticated;
grant execute on function public.account_create_profile(uuid, text, text, integer, text) to service_role;
grant execute on function public.account_verify_answer(text, integer, text) to service_role;
