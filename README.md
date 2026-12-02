# BuddyPlay

**Play with friends. No signup. Just fun.**

BuddyPlay is a lightweight, mobile-first browser gaming platform. The first release contains only **Tic-Tac-Toe (XO Arena)** in single-player and two-player multiplayer modes.

## Approved UI direction

- Clean Playful color theme
- Flat Minimal visual style
- Hybrid layout
- Icon + Title game cards with optional mode badges
- Inter with a system sans-serif fallback
- Light mode only
- Indigo primary `#4F46E5`; page background `#F8FAFC`

The attached BuddyPlay PRD v2.0 and UI Design Documentation are the source of truth. No accounts, additional games, chat, leaderboards, match history, payments, dark mode, spectator mode, or advanced matchmaking are part of the MVP.

## Approved stack

- React 19 + TypeScript
- Vite
- Tailwind CSS
- React Router
- Supabase PostgreSQL, Realtime, and Edge Functions where trusted server-side logic is required
- Cloudflare Pages
- GitHub

## Local setup

Requires Node.js `22.12.0` or newer. Node.js 22 LTS is the approved project runtime because the current Supabase client requires Node.js 22. The repository includes an `.nvmrc` pinned to `22.22.1`; use `nvm use` before installing dependencies.

```bash
npm install
cp .env.example .env.local
npm run dev
```

The development server listens on `0.0.0.0`. Open the local URL printed by Vite.

## Verification commands

```bash
npm test
npm run typecheck
npm run build
npm run preview
```

The production output is written to `dist/`. Tests use Node.js 22's built-in test runner and TypeScript stripping, so run `nvm use` before `npm test`.

## Environment variables

Only public browser configuration belongs in `VITE_` variables.

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | For online features | Public URL of the single BuddyPlay Supabase project. |
| `VITE_SUPABASE_ANON_KEY` | For online features | Public anonymous key used with Row Level Security. |

Copy `.env.example` to `.env.local` and replace the placeholders locally. Never place a Supabase service-role key, secret key, database password, access token, or other private credential in a `VITE_` variable or frontend source file. Real `.env` files are ignored by Git.

The Supabase client is initialized lazily. Online features must show a clear configuration error until both public variables are present.

The dedicated `buddyplay` Supabase project is provisioned in `ap-south-1` with Anonymous Sign-Ins enabled. See `docs/supabase-setup.md` for the applied migrations, security model, and live identity verification results. The migration sources are in `supabase/migrations/`; the local pgTAP smoke test is in `supabase/tests/`.

## Source structure

```text
src/
  app/                    Application composition and routing
  components/             Reusable UI components
  games/tic-tac-toe/      Independent Tic-Tac-Toe module
  features/player/        Temporary player identity and display name
  features/rooms/         Room creation, joining, and room state
  features/lobby/         Lobby and presence
  hooks/                  Shared React hooks
  pages/                  Route-level screens
  services/supabase/      Supabase client and trusted-service integration
  services/realtime/      Presence and Broadcast integration
  styles/                 Tailwind entry and BuddyPlay design tokens
  types/                  Shared TypeScript types
  utils/                  Small shared utilities
supabase/
  migrations/             Reviewed database migrations and RLS
  functions/              Edge Functions for trusted operations
public/
  _redirects              Cloudflare Pages SPA fallback
```

## Current increment

This repository currently contains the verified application foundation only. The temporary foundation route confirms the BuddyPlay brand and build pipeline; it is not the completed landing page or game.

The initial database schema and RLS policies are applied. The display-name and temporary-identity flow is live-verified with reusable form components, validation tests, persistent Supabase sessions, and loading/error states. Trusted room operations now support room creation, joining by code, leaving, host-only start, heartbeat/host recovery, and 30-minute inactivity expiry through a JWT-protected Edge Function. The create/join/lobby UI uses membership-scoped reads, private Realtime broadcasts, and Presence. Live two/three-client checks passed for room lifecycle, RLS isolation, concurrent-create safety, and realtime events; test data was removed. Game selection, game detail/mode choice, and local single-player Tic-Tac-Toe are now implemented with a rules engine and bot. Multiplayer match creation, trusted move validation, realtime gameplay synchronization, results/rematch, deployment, and full browser/separate-device accessibility verification remain subsequent increments.

## Deployment

Cloudflare Pages configuration, environment setup, Supabase migrations, and the multi-session verification checklist will be completed and documented in their respective implementation increments.