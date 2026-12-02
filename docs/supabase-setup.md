# BuddyPlay Supabase Setup

## Provisioned project

- Name: `buddyplay`
- Ref: `uhcssokwevgbrjmwlzjx`
- Region: `ap-south-1`
- Plan: Free
- Database/API/Realtime health: verified `ACTIVE_HEALTHY`

No existing project was reused.

## Required dashboard configuration

Anonymous Sign-Ins are enabled for the project. The dashboard location for this setting is:

**Supabase Dashboard → Authentication → Sign In / Providers → Anonymous → Enable**

Direct project link:

`https://supabase.com/dashboard/project/uhcssokwevgbrjmwlzjx/auth/providers`

The following settings were applied through the connector:

- Email provider: disabled.
- Phone provider: disabled.
- Anonymous sign-ups: enabled at the general signup level.
- Site URL: `http://localhost:5173`.
- Redirect allow list: `http://localhost:5173,https://buddyplay.pages.dev`.
- JWT expiry: 3600 seconds.
- Refresh-token rotation: preserved as enabled.
- Refresh-token reuse interval: 10 seconds.

Email and phone providers remain disabled. Do not add OAuth, email, phone, CAPTCHA, or another identity service to the MVP without approval.

## Applied migrations

| Version | Name | Purpose |
| --- | --- | --- |
| `20261202120505` | `initial_buddyplay_schema` | Creates the five PRD tables, constraints, indexes, RLS, Realtime policies, and helper functions. |
| `20261202120555` | `harden_function_grants` | Removes unnecessary function execution privileges and applies least privilege. |
| `20261202124034` | `trusted_room_operations` | Adds service-role-only room create/join/leave/start/heartbeat operations with 30-minute expiry. |
| `20261202124351` | `room_host_recovery` | Adds heartbeat-based stale-host recovery after 45 seconds. |
| `20261202124508` | `room_concurrency_hardening` | Serializes per-player membership decisions and prevents non-member leave data exposure. |
| `20261202125807` | `trusted_match_gameplay` | Adds trusted match creation, authoritative move validation, state versions, results, and abandonment. |
| `20261202130828` | `rematch_flow` | Adds two-party same-room rematch requests and immutable prior match results. |

The migration source files are in `supabase/migrations/`.

## Security model

- `players` uses the anonymous Supabase Auth user ID.
- A browser may create/update only its own player row.
- Players can read themselves and players sharing a room.
- Rooms are readable only by current members.
- Memberships are readable only within the same room.
- Matches/results are readable only by participants.
- Browser clients cannot directly insert rooms, memberships, matches, or results.
- Room/match mutations will use trusted Edge Functions.
- Realtime uses private `room:{room_uuid}` topics.
- Clients may publish Presence but not arbitrary game Broadcasts.

## Anonymous identity recovery

A persisted browser session can outlive the anonymous Auth user it references
(for example, after test cleanup or server-side user deletion). In that state,
`getSession()` still returns local session data, but inserting the player row
fails because `players.id` references `auth.users(id)`. The observed response
was HTTP 409 with PostgreSQL code `23503` on `players_id_fkey`.

The identity service now validates the persisted user with `auth.getUser()`
before using its ID. A confirmed invalid/missing user or refresh session is
cleared with a local-only sign-out, and the next save creates a fresh anonymous
identity. A foreign-key race between validation and insert also clears the
orphaned session and retries exactly once. Temporary network/Auth failures do
not clear the session; **Try restoring again** reruns the same validation and
restoration path. Development diagnostics include the operation, Supabase
error code/message, and boolean auth state without tokens, session objects, or
display names.

This recovery uses the existing Auth and RLS model. It does not weaken
policies, require a service-role key in the browser, or need a database
migration.

## Verification completed

The live transaction test created three temporary users and two rooms, then verified:

- Membership-scoped player, room, match, and result reads.
- Cross-room and outsider isolation.
- Direct browser insert/update denial for rooms, matches, and results.
- Prevention of one user inserting another player's identity.
- Duplicate room membership rejection.
- One-active-match-per-room enforcement.
- Function execution privileges.

Result: **15/15 checks passed**. The entire test transaction was rolled back. No test users, rooms, matches, or results remain.

Live trusted-room verification also passed for anonymous user creation, room creation, normalized code joining, duplicate joins, full and in-progress rejection, membership-scoped reads, private Realtime broadcasts, host-only start, host migration, last-member expiry, concurrent create idempotency, heartbeat activity, and non-member leave denial. Test identities, rooms, and memberships were removed after verification.

Live gameplay verification passed 15/15 checks for match creation, Realtime moves, turn/participant/cell rejection, stale-version recovery, win/draw persistence, and participant-only result reads. Live rematch verification passed 14/14 checks for two-party consent, self-accept rejection, idempotent rematch creation, winner-based X/O rotation, draw behavior, immutable prior results, and Realtime rematch events. All temporary gameplay and rematch data was removed.

## Local verification

A pgTAP smoke test is available at `supabase/tests/rls_security_test.sql`. With the Supabase CLI and a local stack, run:

```bash
supabase start
supabase db reset
supabase test db
```

The Supabase CLI is not a frontend runtime dependency and is not installed by `npm install`.

## Environment variables

Public browser configuration:

```dotenv
VITE_SUPABASE_URL=https://uhcssokwevgbrjmwlzjx.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable-or-anon-key>
```

Private local configuration:

```dotenv
SUPABASE_DB_PASSWORD=<database-password>
```

Never expose `SUPABASE_DB_PASSWORD`, a service-role key, a secret key, or an access token through a `VITE_` variable or frontend source.