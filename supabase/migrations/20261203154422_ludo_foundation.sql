-- Ludo foundation (phase 1).
--   * Ludo rooms hold 2 to 4 seats. Every other game still uses exactly 2.
--   * Ludo matches have no player_x / player_o. Their seats live in match_seats.
--   * matches.turn_deadline holds the 15 second action deadline.
--   * The Ludo board is validated by shape. Rules run in the trusted service path.
-- The game row stays disabled until the action and room flows are verified.

insert into public.games (id, display_name, enabled)
values ('ludo', 'Ludo', false)
on conflict (id) do nothing;

alter table public.rooms drop constraint rooms_capacity_valid;
alter table public.rooms
  add constraint rooms_capacity_valid
  check (capacity between 2 and 4 and (capacity = 2 or game_id = 'ludo'));

alter table public.matches alter column player_x_id drop not null;
alter table public.matches alter column player_o_id drop not null;
alter table public.matches
  add constraint matches_seats_present
  check (game_id = 'ludo' or (player_x_id is not null and player_o_id is not null));
alter table public.matches add column if not exists turn_deadline timestamptz;

-- ---------------------------------------------------------------------------
-- Board validation (shape and range only; rules are checked by the engine)
-- ---------------------------------------------------------------------------
create or replace function public.is_valid_ludo_board(p_board jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select
    pg_catalog.jsonb_typeof(p_board) = 'object'
    and pg_catalog.jsonb_typeof(p_board -> 'players') = 'array'
    and pg_catalog.jsonb_array_length(p_board -> 'players') between 2 and 4
    and pg_catalog.jsonb_typeof(p_board -> 'ranked') = 'array'
    and (p_board ->> 'status') in ('IN_PROGRESS', 'FINISHED')
    and (p_board ->> 'phase') in ('ROLL', 'MOVE')
    and (p_board ->> 'turn') in ('red', 'green', 'yellow', 'blue')
    and (p_board -> 'dice' = 'null'::jsonb or (p_board ->> 'dice') ~ '^[1-6]$')
    and (p_board -> 'lastRoll' = 'null'::jsonb or (p_board ->> 'lastRoll') ~ '^[1-6]$')
    and (p_board ->> 'sixStreak') ~ '^[0-3]$'
    and (
      select count(distinct pl ->> 'color') = pg_catalog.jsonb_array_length(p_board -> 'players')
      from pg_catalog.jsonb_array_elements(p_board -> 'players') as pl
    )
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_board -> 'players') as pl
      where pg_catalog.jsonb_typeof(pl) <> 'object'
        or (pl ->> 'color') not in ('red', 'green', 'yellow', 'blue')
        or pg_catalog.jsonb_typeof(pl -> 'tokens') <> 'array'
        or pg_catalog.jsonb_array_length(pl -> 'tokens') <> 4
        or not (pl -> 'rank' = 'null'::jsonb or (pl ->> 'rank') ~ '^[1-4]$')
        or exists (
          select 1
          from pg_catalog.jsonb_array_elements(pl -> 'tokens') as t
          where pg_catalog.jsonb_typeof(t) <> 'number'
            or (t #>> '{}') !~ '^-?[0-9]{1,2}$'
            or (case when (t #>> '{}') ~ '^-?[0-9]{1,2}$' then (t #>> '{}')::integer else 99 end)
               not between -1 and 56
        )
    );
$function$;

create or replace function public.is_valid_match_board(p_game_id text, p_board jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case p_game_id
    when 'tic-tac-toe' then public.is_valid_tic_tac_toe_board(p_board)
    when 'connect-four' then public.is_valid_connect_four_board(p_board)
    when 'memory-match' then public.is_valid_memory_match_board(p_board)
    when 'dots-and-boxes' then public.is_valid_dots_board(p_board)
    when 'stone-paper-scissors' then public.is_valid_sps_board(p_board)
    when 'ludo' then public.is_valid_ludo_board(p_board)
    else false
  end;
$function$;

-- ---------------------------------------------------------------------------
-- Seats: one row per colour in a Ludo match. Service role only.
-- ---------------------------------------------------------------------------
create table if not exists public.match_seats (
  match_id uuid not null references public.matches (id) on delete cascade,
  color text not null check (color in ('red', 'green', 'yellow', 'blue')),
  seat_kind text not null check (seat_kind in ('HUMAN', 'BOT')),
  player_id uuid references public.players (id),
  -- Set when a bot took the seat from this player. The player's old row is kept for the record.
  took_over_from uuid references public.players (id),
  rank smallint check (rank between 1 and 4),
  primary key (match_id, color),
  constraint match_seats_kind_player check (
    (seat_kind = 'HUMAN' and player_id is not null and took_over_from is null)
    or (seat_kind = 'BOT' and player_id is null)
  )
);

create unique index if not exists match_seats_player_once
  on public.match_seats (match_id, player_id)
  where player_id is not null;

alter table public.match_seats enable row level security;
revoke all on table public.match_seats from public, anon, authenticated;
grant select, insert, update, delete on table public.match_seats to service_role;
