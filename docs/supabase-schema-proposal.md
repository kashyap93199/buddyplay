# BuddyPlay Supabase Schema Proposal

Status: **proposal only — not applied**

Project: `buddyplay`

Project ref: `uhcssokwevgbrjmwlzjx`

Region: `ap-south-1`

## 1. Identity model

Use Supabase Anonymous Auth as BuddyPlay's temporary identity. The user still sees only a display-name prompt; there is no email, password, OAuth, account screen, or profile feature.

The anonymous auth user ID becomes `players.id`. This allows RLS to use `auth.uid()` and supports refresh/reconnect in the same browser.

Required configuration:

- Enable anonymous sign-ins.
- Keep email/password authentication unused by the application. Disable the email provider if approved.
- Keep general signups enabled because anonymous sign-in creates an anonymous auth user.
- Keep Supabase's anonymous-user rate limiting enabled.
- Do not add CAPTCHA, OAuth, or any external identity service to the MVP.

## 2. Tables

### `players`

Temporary player identity and display name.

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | Primary key; references `auth.users(id)` on delete cascade |
| `display_name` | `text` | Required; trimmed; 1–20 characters; control characters rejected |
| `created_at` | `timestamptz` | Required; default `now()` |
| `last_seen_at` | `timestamptz` | Required; default `now()` |

### `rooms`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | Primary key; default `gen_random_uuid()` |
| `code` | `text` | Required; unique; exactly 6 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` |
| `game_id` | `text` | Required; only `tic-tac-toe` in MVP |
| `host_id` | `uuid` | Required; references `players(id)` |
| `status` | `text` | Required; `CREATED`, `WAITING`, `READY`, `PLAYING`, `COMPLETED`, or `EXPIRED` |
| `capacity` | `smallint` | Required; default and fixed value `2` |
| `created_at` | `timestamptz` | Required; default `now()` |
| `last_activity_at` | `timestamptz` | Required; default `now()` |
| `current_match_id` | `uuid` | Nullable; references `matches(id)` |

### `room_players`

| Column | Type | Constraints |
| --- | --- | --- |
| `room_id` | `uuid` | References `rooms(id)` on delete cascade |
| `player_id` | `uuid` | References `players(id)` on delete cascade |
| `joined_at` | `timestamptz` | Required; default `now()` |
| `connection_status` | `text` | Required; `online` or `offline`; default `offline` until Presence confirms |
| `role` | `text` | Required; `host` or `player` |
| `ready` | `boolean` | Required; default `false` |

Primary key: `(room_id, player_id)`. This directly prevents duplicate joins.

### `matches`

The PRD requires authoritative current state but forbids storing every move. This proposal stores only the **current board snapshot and turn**, not move history.

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | Primary key; default `gen_random_uuid()` |
| `room_id` | `uuid` | Required; references `rooms(id)` on delete cascade |
| `game_id` | `text` | Required; only `tic-tac-toe` |
| `player_x_id` | `uuid` | Required; references `players(id)` |
| `player_o_id` | `uuid` | Required; references `players(id)` |
| `status` | `text` | Required; `ACTIVE`, `COMPLETED`, or `ABANDONED` |
| `board` | `jsonb` | Required; exactly nine entries; each `X`, `O`, or `null` |
| `current_turn` | `uuid` | Nullable; must be one of the two match players |
| `state_version` | `integer` | Required; default `0`; increments after every accepted move |
| `winner_id` | `uuid` | Nullable; references `players(id)` |
| `started_at` | `timestamptz` | Required; default `now()` |
| `ended_at` | `timestamptz` | Nullable |

Constraints must prevent the same player occupying both marks and require a completed match to have `ended_at`.

### `match_results`

Written only after a match ends.

| Column | Type | Constraints |
| --- | --- | --- |
| `match_id` | `uuid` | References `matches(id)` on delete cascade |
| `player_id` | `uuid` | References `players(id)` on delete cascade |
| `result` | `text` | Required; `WIN`, `LOSS`, or `DRAW` |
| `score` | `integer` | Required; default `0` |
| `created_at` | `timestamptz` | Required; default `now()` |

Primary key: `(match_id, player_id)`.

## 3. Indexes

- `rooms(code)` through the unique constraint.
- `rooms(status, last_activity_at)` for cleanup.
- `room_players(player_id, room_id)` for membership and reconnect lookups.
- `matches(room_id, started_at desc)` for the current match.
- `match_results(player_id, match_id)` for result lookups.

## 4. RLS and grants

Enable RLS on every public table and remove broad `anon`/`authenticated` table grants.

The browser receives read-only, membership-scoped access:

- `players`: a player can read/update their own row. A player can read another player only when both share a room. Insert must use `id = auth.uid()` and valid name constraints.
- `rooms`: only current room members can read the room. No direct browser inserts, updates, or deletes.
- `room_players`: only members of the same room can read membership rows. No direct browser writes.
- `matches`: only the two match participants can read a match. No direct browser writes.
- `match_results`: only match participants can read results. No direct browser writes.

All room mutations and all match mutations go through trusted Edge Functions using server-only credentials. The frontend must never submit an authoritative board, winner, or result.

A `SECURITY DEFINER` membership helper may be used to avoid recursive RLS. It must have a fixed `search_path`, expose only a boolean, and be executable only where needed.

## 5. Realtime authorization

Use private room topics named `room:{room_uuid}` and RLS on `realtime.messages`.

- Room members may receive Broadcast and Presence messages for their room topic.
- Room members may publish Presence for their room topic.
- Clients may not publish arbitrary game Broadcast events.
- Trusted server functions publish `game_started`, `move_made`, `turn_changed`, `game_ended`, rematch, and room events.
- Removing a membership does not instantly revoke an already-open Realtime connection because Realtime caches policy results. The client must also be disconnected/resubscribed after leave and server events must contain no secrets.

## 6. Trusted server operations

The following operations require Edge Functions or equivalent trusted server logic:

1. Create a room with a cryptographically random six-character code and collision retry.
2. Join a room by code with validation for invalid, expired, full, already joined, duplicate, and in-progress cases.
3. Leave a room and migrate host or expire an empty room.
4. Start a game after checking host, membership, capacity, and room state.
5. Make a move after checking membership, match status, turn, cell, board state, and state version.
6. End a match and write both result rows atomically.
7. Request and accept a rematch without allowing conflicting concurrent matches.
8. Expire inactive rooms and clean up abandoned state.

Important actions use the authenticated user from the request JWT; they never trust a client-supplied player ID.

## 7. Defaults requiring approval

- Maximum display-name length: **20 Unicode code points**.
- Room inactivity expiry: **30 minutes**.
- Room code length: **6 characters**, using only `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- Capacity: **2**.
- Single active match per room.

## 8. Verification before rollout

- Confirm RLS is enabled on all public application tables.
- Confirm no `anon` table access.
- Confirm anonymous users can only access their own identity and member rooms.
- Confirm direct browser writes to rooms, membership, matches, and results are denied.
- Confirm duplicate joins are impossible.
- Confirm cross-room reads and Realtime subscriptions are denied.
- Confirm two separate browser sessions can create/join and see each other through authorized reads.
- Confirm the service-role/secret key is absent from frontend source and Git.

This proposal must be approved before it is converted into a migration and applied.