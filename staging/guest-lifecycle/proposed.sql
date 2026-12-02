-- REVIEW ONLY. Do not place in the production migration directory yet.
begin;
alter table public.players add column auth_user_id uuid references auth.users(id) on delete set null,
  add column guest_session_id uuid,
  add column cleanup_claimed_at timestamptz;
update public.players set auth_user_id = id,
  last_seen_at = least(last_seen_at, statement_timestamp());
alter table public.players drop constraint players_id_fkey,
  add constraint players_auth_identity_check check (auth_user_id is null or auth_user_id = id);
create index players_guest_cleanup_idx on public.players(last_seen_at, id) where auth_user_id is not null;

-- Historical identities stay in players; snapshots protect names from later edits.
alter table public.matches add column player_x_name text, add column player_o_name text;
update public.matches m set player_x_name = x.display_name, player_o_name = o.display_name
from public.players x, public.players o
where m.status = 'COMPLETED' and x.id = m.player_x_id and o.id = m.player_o_id;

create function public.guest_active(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.players p join auth.users u on u.id = p.auth_user_id
    where p.id = p_id and u.is_anonymous and p.cleanup_claimed_at is null
      and p.last_seen_at > statement_timestamp() - interval '24 hours');
$$;
create function public.guest_token_valid() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id'
      and u.is_anonymous and (s.not_after is null or s.not_after > statement_timestamp()));
$$;
create function public.guest_can_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.guest_token_valid() and public.guest_active(auth.uid()) and exists (
    select 1 from public.players p where p.id = auth.uid()
      and (p.guest_session_id is null or p.guest_session_id::text = auth.jwt()->>'session_id'));
$$;
create function public.guard_guest_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if TG_OP = 'INSERT' then
    if new.id is distinct from auth.uid() or not public.guest_token_valid() then
      raise exception 'Invalid guest session' using errcode = '42501';
    end if;
    new.auth_user_id := new.id;
    new.guest_session_id := (auth.jwt()->>'session_id')::uuid;
    new.created_at := clock_timestamp();
    new.last_seen_at := new.created_at;
  elsif auth.uid() is not null then
    if not public.guest_can_access() or old.cleanup_claimed_at is not null
      or old.last_seen_at <= clock_timestamp() - interval '24 hours' then
      raise exception 'Expired guest session' using errcode = '42501';
    end if;
    new.guest_session_id := coalesce(old.guest_session_id, (auth.jwt()->>'session_id')::uuid);
    new.last_seen_at := clock_timestamp();
  end if;
  return new;
end;
$$;
create trigger guest_profile_insert before insert on public.players for each row execute function public.guard_guest_profile();
create trigger guest_profile_update before update of last_seen_at, display_name on public.players for each row execute function public.guard_guest_profile();
create policy valid_guest_profile_read on public.players as restrictive for select to authenticated using (case when id = (select auth.uid()) then
  (select public.guest_token_valid()) and auth_user_id = id and cleanup_claimed_at is null
    and last_seen_at > statement_timestamp() - interval '24 hours'
    and (guest_session_id is null or guest_session_id::text = (select auth.jwt()->>'session_id'))
  else (select public.guest_can_access()) end);
create policy valid_guest_profile_update on public.players as restrictive for update to authenticated using ((select public.guest_can_access())) with check ((select public.guest_can_access()));
create policy valid_guest_profile_insert on public.players as restrictive for insert to authenticated with check ((select public.guest_token_valid()));
do $$ declare t text; begin
  foreach t in array array['rooms','room_players','matches','match_results'] loop
    execute format('create policy valid_guest_read on public.%I as restrictive for select to authenticated using ((select public.guest_can_access()))', t);
  end loop;
end $$;
create policy valid_guest_realtime_read on realtime.messages as restrictive for select to authenticated using ((select public.guest_can_access()));
create policy valid_guest_realtime_presence on realtime.messages as restrictive for insert to authenticated with check ((select public.guest_can_access()));

-- Derive offline state without needing an update from a closed browser.
create function public.current_guest_status() returns table(last_heartbeat_at timestamptz, expires_at timestamptz, online boolean)
language sql stable security definer set search_path = '' as $$
  select p.last_seen_at, p.last_seen_at + interval '24 hours',
    p.last_seen_at > statement_timestamp() - interval '45 seconds'
  from public.players p where p.id = auth.uid() and public.guest_can_access();
$$;

create function public.record_guest_heartbeat() returns table(last_heartbeat_at timestamptz, expires_at timestamptz, online boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.guest_can_access() then raise exception 'Expired guest session' using errcode = '42501'; end if;
  return query update public.players p set last_seen_at = clock_timestamp()
    where p.id = auth.uid() and p.cleanup_claimed_at is null
      and p.last_seen_at > clock_timestamp() - interval '24 hours'
    returning p.last_seen_at, p.last_seen_at + interval '24 hours', true;
  if not found then raise exception 'Expired guest session' using errcode = '42501'; end if;
end;
$$;

-- Lock the actor before every existing trusted room mutation. Old implementations
-- remain callable only by their owner, not via direct service-role RPC.
create function public.lock_live_guest(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.players where id = p_id for update;
  return public.guest_active(p_id) and exists(select 1 from public.players where id = p_id
    and last_seen_at > clock_timestamp() - interval '24 hours');
end;
$$;
do $wrappers$ declare r record; begin
  for r in select * from (values
    ('create_room','uuid,text','p_player_id uuid,p_game_id text default ''tic-tac-toe''','$1,$2','$1'),
    ('join_room','uuid,text','p_player_id uuid,p_code text','$1,$2','$1'),
    ('start_room','uuid,uuid','p_room_id uuid,p_player_id uuid','$1,$2','$2'),
    ('leave_room','uuid,uuid','p_room_id uuid,p_player_id uuid','$1,$2','$2'),
    ('heartbeat_room','uuid,uuid','p_room_id uuid,p_player_id uuid','$1,$2','$2'),
    ('make_match_move','uuid,uuid,integer,integer','p_match_id uuid,p_player_id uuid,p_cell_index integer,p_expected_version integer','$1,$2,$3,$4','$2'),
    ('request_match_rematch','uuid,uuid','p_match_id uuid,p_player_id uuid','$1,$2','$2'),
    ('accept_match_rematch','uuid,uuid','p_match_id uuid,p_player_id uuid','$1,$2','$2')
  ) as x(n,sig,args,params,actor) loop
    execute format('alter function public.%I(%s) rename to %I',r.n,r.sig,r.n||'_guest_internal');
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated, service_role',r.n||'_guest_internal',r.sig);
    execute format($f$create function public.%I(%s) returns jsonb language plpgsql security definer set search_path = '' as $body$
      begin
        if not public.lock_live_guest(%s) then return jsonb_build_object('ok',false,'code','TEMPORARY_PLAYER_REQUIRED'); end if;
        update public.players set last_seen_at = clock_timestamp() where id = %s;
        return public.%I(%s);
      end;$body$$f$,r.n,r.args,r.actor,r.actor,r.n||'_guest_internal',r.params);
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated',r.n,r.sig);
    execute format('grant execute on function public.%I(%s) to service_role',r.n,r.sig);
  end loop;
end $wrappers$;

create function public.protect_guest_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'ACTIVE' then
    if not public.lock_live_guest(least(new.player_x_id,new.player_o_id))
      or not public.lock_live_guest(greatest(new.player_x_id,new.player_o_id)) then
      raise exception 'Match participant guest session expired' using errcode = '42501';
    end if;
  end if;
  if new.status = 'COMPLETED' then
    if tg_op = 'UPDATE' and old.status = 'COMPLETED' then
      new.player_x_name := old.player_x_name; new.player_o_name := old.player_o_name;
    else
      select display_name into new.player_x_name from public.players where id = new.player_x_id;
      select display_name into new.player_o_name from public.players where id = new.player_o_id;
    end if;
  end if;
  return new;
end;
$$;
create trigger protect_guest_match before insert or update of status, player_x_name, player_o_name on public.matches
for each row execute function public.protect_guest_match();

-- Start enters this helper through the owner-only trusted path.
revoke execute on function public.create_match_for_room(uuid,uuid) from service_role;

-- Never expire an active match's room via the legacy opportunistic sweep.
create or replace function public.expire_stale_rooms() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.rooms r set status = 'EXPIRED'
  where r.status not in ('COMPLETED','EXPIRED','PLAYING')
    and r.last_activity_at < statement_timestamp() - interval '30 minutes'
    and not exists(select 1 from public.matches m where m.room_id = r.id and m.status = 'ACTIVE');
  get diagnostics n = row_count;
  return n;
end;
$$;

create function public.guest_cleanup_eligible(p_id uuid) returns boolean
language sql volatile security definer set search_path = '' as $$
  select exists(select 1 from public.players p join auth.users u on u.id = p.auth_user_id
    where p.id = p_id and u.is_anonymous
      and p.last_seen_at <= clock_timestamp() - interval '24 hours'
      and not exists(select 1 from public.matches m where m.status = 'ACTIVE'
        and p.id in (m.player_x_id,m.player_o_id,m.current_turn,m.winner_id))
      and not exists(select 1 from public.rooms r where (r.status not in ('COMPLETED','EXPIRED')
          or exists(select 1 from public.matches m where m.room_id = r.id and m.status = 'ACTIVE'))
        and (r.host_id = p.id or exists(select 1 from public.room_players rp where rp.room_id = r.id and rp.player_id = p.id))));
$$;
create function public.guest_cleanup_candidates(p_limit integer default 50)
returns table(player_id uuid, last_heartbeat_at timestamptz, expires_at timestamptz, online boolean, claimed boolean)
language sql volatile security definer set search_path = '' as $$
  select p.id, p.last_seen_at, p.last_seen_at + interval '24 hours',
    p.last_seen_at > clock_timestamp() - interval '45 seconds', p.cleanup_claimed_at is not null
  from public.players p where p.auth_user_id is not null and p.last_seen_at <= clock_timestamp() - interval '24 hours'
    and public.guest_cleanup_eligible(p.id)
  order by p.last_seen_at,p.id limit least(greatest(coalesce(p_limit,50),1),100);
$$;
create function public.claim_guest_cleanup(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.players where id = p_id for update;
  if not public.guest_cleanup_eligible(p_id) then return false; end if;
  update public.players set cleanup_claimed_at = coalesce(cleanup_claimed_at,clock_timestamp()) where id = p_id;
  delete from public.room_players rp using public.rooms r where rp.player_id = p_id and rp.room_id = r.id
    and r.status in ('COMPLETED','EXPIRED');
  delete from public.match_rematch_requests where requester_id = p_id;
  return true;
end;
$$;
revoke all on function public.guest_active(uuid), public.guest_token_valid(), public.guest_can_access(),
 public.guard_guest_profile(), public.current_guest_status(), public.record_guest_heartbeat(), public.lock_live_guest(uuid), public.protect_guest_match(),
 public.guest_cleanup_eligible(uuid), public.guest_cleanup_candidates(integer), public.claim_guest_cleanup(uuid)
 from public, anon, authenticated, service_role;
grant execute on function public.guest_token_valid(), public.guest_can_access(), public.current_guest_status(), public.record_guest_heartbeat() to authenticated;
grant execute on function public.guest_cleanup_candidates(integer), public.claim_guest_cleanup(uuid) to service_role;
commit;
