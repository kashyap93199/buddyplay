# Temporary guest lifecycle — staging review

**Production untouched.** No migration, deployment, schedule, or Auth deletion was run on the hosted project. The last measured live baseline was 26 anonymous Auth users; no production count was collected in this isolated phase. The proposed SQL and Edge Function are outside the deployment directories. The HTTP handler is always dry-run; a request cannot enable deletion.

## Recovery and reproducibility

Commit `789d79b` checkpoints all pre-migration app work, including anonymous initialization hardening. `pre-migration.bundle` was verified with `git bundle verify`; recover it with `git clone path/to/pre-migration.bundle`. It contains Git history, not secrets or live database contents. A production database backup and restore rehearsal are required before any future live migration.

The staging harness uses PGlite 0.6.1, a real isolated PostgreSQL engine with minimal Auth and Realtime fixture schemas. From the repository root, run:

```sh
npm install --prefix /tmp/bp-pg --no-audit --no-fund @electric-sql/pglite@0.6.1
cp staging/guest-lifecycle/test.mjs /tmp/bp-pg/test.mjs
node /tmp/bp-pg/test.mjs
```

The harness applies all existing migrations, then the proposal. See `test-results.txt` for the captured output. The synthetic Auth deletion is a direct fixture SQL delete, not a test of GoTrue or the Admin API.

## FK and dependency impact

| Existing dependency | Proposed effect |
| --- | --- |
| `players.id → auth.users.id ON DELETE CASCADE` | Replaced by `players.auth_user_id → auth.users.id ON DELETE SET NULL`, constrained to equal the player UUID when non-null. `players.id` stays stable. Browser inserts are verified against the actual anonymous Auth session and cannot attach arbitrary IDs. |
| `rooms.host_id → players.id`; `rooms.current_match_id → matches.id` | Unchanged. No room deletion; rooms with live state block cleanup, as do active matches. Stale-room sweep skips `PLAYING` rooms and any room with an active match. |
| `room_players → rooms/players` (cascade) | Unchanged. Only memberships in terminal rooms are removed by a successful claim. |
| `matches.room_id → rooms.id` (cascade); participant, turn, and winner IDs → players | Unchanged. Historical player rows prevent dangling participant and winner references. Completed match names are snapshotted at completion; legacy snapshots are backfilled from the current retained profiles because earlier name changes cannot be reconstructed. |
| `match_results → matches/players` (cascade); rematch requests → matches/players (cascade) | Unchanged. Results stay intact; only the claimed guest's transient rematch requests are removed. |

No existing triggers were defined in the checked-in migrations. Existing owner, room-membership, participant, and private Realtime policies remain in place; restrictive session policies are added. Three player fields are added: the nullable Auth link, the bound Auth session ID, and the irreversible cleanup-claim timestamp. Expiry and online status are derived from the existing server-stamped `last_seen_at`. Former profiles remain as historical participant records; the design does not promise erasure of their historical names.

## Cleanup and safety

The read-only candidate RPC and mutating claim RPC are service-role only. Claim locks the player row and rechecks identity type, inactivity, and protected state before marking the guest permanently ineligible. Heartbeat and trusted room mutation gates check expiration; new active matches lock and validate both participants. A failed external delete can retry a still-eligible claim. After Auth deletion, the nullable link makes later claims a no-op. The endpoint emits structured run logs without credentials. The uncalled Admin worker checks the Auth user is still anonymous and treats a missing user as already absent.

## Gates before considering a production rollout

- Verify live Auth configuration and the actual schema (including Auth sessions and any external Auth FKs, Storage ownership, dashboard changes, and installed Realtime policies) on disposable Supabase staging, not just against the migration history. This review does not purport to be a live catalog audit.
- Wire the 10-second global heartbeat and an explicit expired-session recovery UX in the client. Stage a request-scoped, JWT-bound `guest_can_access` check in the room Edge Function in addition to the atomic database actor expiry check. Validate Realtime disconnect/rejoin behavior with real channels; RLS alone does not forcibly evict existing sockets.
- Test Auth Admin deletion and stale JWTs in disposable hosted staging. Admin get/delete is not atomic with account conversion; before enabling deletion, prohibit account conversion for managed guests or provide an atomic alternative. Verify deployed secret configuration and retries/concurrent claims against real services.
- Agree on how to resolve stranded active matches. This proposal deliberately leaves these guests and rooms protected; it never silently abandons or deletes them. It also leaves Auth-only orphan users and physical room pruning out of scope until separate eligibility rules are reviewed.
- Capture a real production backup before any approved application, inspect lock/backfill impact, and run a dry-run review before discussing a deletion-enabled release. Nothing here creates a schedule.

## Corrections found in the Phase 2 deliverable review

- **Behavior change not previously disclosed:** the proposed `expire_stale_rooms()` replacement excludes `PLAYING` rooms and any room with an active match. The original (`20261202124034_trusted_room_operations.sql`) expires every non-`COMPLETED`/`EXPIRED` room after 30 minutes idle. Consequence: an abandoned in-game room never expires, and `guest_cleanup_eligible` treats it as live, so its guests stay blocked from cleanup indefinitely. Needs an explicit product decision (for example, an abandonment timeout that still protects a genuinely live match) before any rollout.
- The proposed `record_guest_heartbeat` / `current_guest_status` RPCs are not yet called by any client code. The global 10-second heartbeat and offline UI are not implemented; the proposal is database-only.
- No client file, Edge Function, or `supabase/config` file has been changed by the staging proposal. The only app-code changes are in checkpoint `789d79b`.
