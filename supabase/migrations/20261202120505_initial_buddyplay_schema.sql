-- BuddyPlay initial schema
-- Approved scope: PRD v2.0 sections 9, 10, 13, and 14.
-- Browser clients receive membership-scoped reads and player-owned identity writes.
-- Room, match, result, and game-event mutations require trusted server logic.

begin;

create table public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint players_display_name_valid check (
    char_length(display_name) between 1 and 20
    and display_name = btrim(display_name)
    and display_name !~ '[[:cntrl:]]'
  )
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  game_id text not null,
  host_id uuid not null references public.players (id),
  status text not null default 'CREATED',
  capacity smallint not null default 2,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  current_match_id uuid,
  constraint rooms_code_valid check (
    code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'
  ),
  constraint rooms_game_valid check (game_id = 'tic-tac-toe'),
  constraint rooms_status_valid check (
    status in ('CREATED', 'WAITING', 'READY', 'PLAYING', 'COMPLETED', 'EXPIRED')
  ),
  constraint rooms_capacity_valid check (capacity = 2)
);

create table public.room_players (
  room_id uuid not null references public.rooms (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  joined_at timestamptz not null default now(),
  connection_status text not null default 'offline',
  role text not null,
  ready boolean not null default false,
  primary key (room_id, player_id),
  constraint room_players_connection_status_valid check (
    connection_status in ('online', 'offline')
  ),
  constraint room_players_role_valid check (role in ('host', 'player'))
);

create or replace function public.is_valid_tic_tac_toe_board(p_board jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    p_board is not null
    and jsonb_typeof(p_board) = 'array'
    and jsonb_array_length(p_board) = 9
    and not exists (
      select 1
      from jsonb_array_elements(p_board) as cells(value)
      where cells.value not in ('null'::jsonb, '"X"'::jsonb, '"O"'::jsonb)
    );
$$;

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  game_id text not null,
  player_x_id uuid not null references public.players (id),
  player_o_id uuid not null references public.players (id),
  status text not null default 'ACTIVE',
  board jsonb not null default '[null,null,null,null,null,null,null,null,null]'::jsonb,
  current_turn uuid references public.players (id),
  state_version integer not null default 0,
  winner_id uuid references public.players (id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint matches_game_valid check (game_id = 'tic-tac-toe'),
  constraint matches_status_valid check (
    status in ('ACTIVE', 'COMPLETED', 'ABANDONED')
  ),
  constraint matches_distinct_players check (player_x_id <> player_o_id),
  constraint matches_board_valid check (
    public.is_valid_tic_tac_toe_board(board)
  ),
  constraint matches_state_version_valid check (state_version >= 0),
  constraint matches_turn_participant check (
    current_turn is null
    or current_turn in (player_x_id, player_o_id)
  ),
  constraint matches_winner_participant check (
    winner_id is null
    or winner_id in (player_x_id, player_o_id)
  ),
  constraint matches_completed_end_time check (
    status <> 'COMPLETED'
    or ended_at is not null
  )
);

alter table public.rooms
  add constraint rooms_current_match_fk
  foreign key (current_match_id) references public.matches (id);

create table public.match_results (
  match_id uuid not null references public.matches (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  result text not null,
  score integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (match_id, player_id),
  constraint match_results_result_valid check (
    result in ('WIN', 'LOSS', 'DRAW')
  ),
  constraint match_results_score_valid check (score >= 0)
);

create index rooms_status_activity_idx
  on public.rooms (status, last_activity_at);

create index room_players_player_room_idx
  on public.room_players (player_id, room_id);

create index matches_room_started_idx
  on public.matches (room_id, started_at desc);

create index match_results_player_match_idx
  on public.match_results (player_id, match_id);

create unique index matches_one_active_per_room_idx
  on public.matches (room_id)
  where status = 'ACTIVE';

-- Fixed-search-path helpers avoid recursive RLS policy lookups.
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_players
    where room_id = p_room_id
      and player_id = (select auth.uid())
  );
$$;

create or replace function public.shares_room_with(p_player_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_players as mine
    join public.room_players as theirs
      on theirs.room_id = mine.room_id
    where mine.player_id = (select auth.uid())
      and theirs.player_id = p_player_id
  );
$$;

create or replace function public.is_match_participant(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.matches
    where id = p_match_id
      and (select auth.uid()) in (player_x_id, player_o_id)
  );
$$;

revoke all on function public.is_valid_tic_tac_toe_board(jsonb) from public;
revoke all on function public.is_room_member(uuid) from public;
revoke all on function public.shares_room_with(uuid) from public;
revoke all on function public.is_match_participant(uuid) from public;

grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.shares_room_with(uuid) to authenticated;
grant execute on function public.is_match_participant(uuid) to authenticated;

alter table public.players enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.matches enable row level security;
alter table public.match_results enable row level security;

revoke all on public.players from anon, authenticated;
revoke all on public.rooms from anon, authenticated;
revoke all on public.room_players from anon, authenticated;
revoke all on public.matches from anon, authenticated;
revoke all on public.match_results from anon, authenticated;

grant select on public.players to authenticated;
grant insert (id, display_name) on public.players to authenticated;
grant update (display_name, last_seen_at) on public.players to authenticated;

grant select on public.rooms to authenticated;
grant select on public.room_players to authenticated;
grant select on public.matches to authenticated;
grant select on public.match_results to authenticated;

create policy "players can read themselves and room peers"
on public.players
for select
to authenticated
using (
  id = (select auth.uid())
  or public.shares_room_with(id)
);

create policy "players can create their own temporary identity"
on public.players
for insert
to authenticated
with check (id = (select auth.uid()));

create policy "players can update their own display name"
on public.players
for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "room members can read their rooms"
on public.rooms
for select
to authenticated
using (public.is_room_member(id));

create policy "room members can read room membership"
on public.room_players
for select
to authenticated
using (public.is_room_member(room_id));

create policy "match participants can read their matches"
on public.matches
for select
to authenticated
using (public.is_match_participant(id));

create policy "match participants can read match results"
on public.match_results
for select
to authenticated
using (public.is_match_participant(match_id));

-- Realtime Authorization: private room topics use "room:{room_uuid}".
-- Clients may receive game broadcasts and publish/receive presence,
-- but may not publish arbitrary game broadcasts.
create policy "room members can receive room realtime messages"
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension in ('broadcast', 'presence')
  and exists (
    select 1
    from public.room_players
    where room_players.player_id = (select auth.uid())
      and 'room:' || room_players.room_id::text = (select realtime.topic())
  )
);

create policy "room members can publish presence"
on realtime.messages
for insert
to authenticated
with check (
  realtime.messages.extension = 'presence'
  and exists (
    select 1
    from public.room_players
    where room_players.player_id = (select auth.uid())
      and 'room:' || room_players.room_id::text = (select realtime.topic())
  )
);

commit;