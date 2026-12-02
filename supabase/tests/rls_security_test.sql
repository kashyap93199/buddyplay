-- BuddyPlay database security verification.
-- Run against a local Supabase test database with:
--   supabase test db

begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

select has_table('public', 'players', 'players table exists');
select has_table('public', 'rooms', 'rooms table exists');
select has_table('public', 'room_players', 'room_players table exists');
select has_table('public', 'matches', 'matches table exists');
select has_table('public', 'match_results', 'match_results table exists');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.players'::regclass),
  'RLS is enabled on players'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.rooms'::regclass),
  'RLS is enabled on rooms'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.room_players'::regclass),
  'RLS is enabled on room_players'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.matches'::regclass),
  'RLS is enabled on matches'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.match_results'::regclass),
  'RLS is enabled on match_results'
);

select ok(
  not has_table_privilege('anon', 'public.rooms', 'SELECT'),
  'anon cannot read rooms'
);
select ok(
  not has_table_privilege('authenticated', 'public.rooms', 'INSERT'),
  'authenticated cannot directly insert rooms'
);
select ok(
  exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'room_players'
      and indexname = 'room_players_pkey'
  ),
  'room membership primary key prevents duplicate joins'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.is_valid_tic_tac_toe_board(jsonb)',
    'EXECUTE'
  ),
  'anon cannot execute the board validator'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.is_valid_tic_tac_toe_board(jsonb)',
    'EXECUTE'
  ),
  'browser roles cannot execute the board validator directly'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.is_valid_tic_tac_toe_board(jsonb)',
    'EXECUTE'
  ),
  'trusted server role can execute the board validator'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.is_room_member(uuid)',
    'EXECUTE'
  ),
  'authenticated role can evaluate room-membership RLS'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.is_room_member(uuid)',
    'EXECUTE'
  ),
  'anon cannot execute room-membership helper'
);

select * from finish();
rollback;