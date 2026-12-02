# BuddyPlay Supabase Setup

## Provisioned project

- Name: `buddyplay`
- Ref: `uhcssokwevgbrjmwlzjx`
- Region: `ap-south-1`
- Plan: Free
- Database/API/Realtime health: verified `ACTIVE_HEALTHY`

No existing project was reused.

## Required dashboard configuration

The connector does not expose the Anonymous Sign-Ins toggle. Before browser identity testing, open:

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

Anonymous sign-ins must also be enabled with the dashboard step above. Do not add OAuth, email, phone, CAPTCHA, or another identity service to the MVP.

## Applied migrations

| Version | Name | Purpose |
| --- | --- | --- |
| `20261202120505` | `initial_buddyplay_schema` | Creates the five PRD tables, constraints, indexes, RLS, Realtime policies, and helper functions. |
| `20261202120555` | `harden_function_grants` | Removes unnecessary function execution privileges and applies least privilege. |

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