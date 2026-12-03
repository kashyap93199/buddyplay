import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const matchService = readFileSync(
  new URL('../src/features/matches/matchService.ts', import.meta.url),
  'utf8',
);
const matchPage = readFileSync(
  new URL('../src/pages/MultiplayerMatchPage.tsx', import.meta.url),
  'utf8',
);
const routes = readFileSync(
  new URL('../src/app/routes.tsx', import.meta.url),
  'utf8',
);
const lobbyPage = readFileSync(
  new URL('../src/pages/RoomLobbyPage.tsx', import.meta.url),
  'utf8',
);
// Terminal-state logic (ABANDONED / COMPLETED) lives in the pure view model,
// and the final-result section lives in the shared victory component.
const victoryCelebration = readFileSync(
  new URL('../src/components/VictoryCelebration.tsx', import.meta.url),
  'utf8',
);
const gameView = readFileSync(
  new URL('../src/features/matches/gameView.ts', import.meta.url),
  'utf8',
);

test('multiplayer moves use the trusted room-operations function', () => {
  assert.match(matchService, /functions\.invoke<MatchResponse>\(\s*'room-operations'/);
  assert.match(matchService, /action: 'move'/);
  assert.match(matchService, /expectedVersion/);
  assert.match(matchService, /cellIndex/);
});

test('match reads use participant-scoped tables without browser writes', () => {
  assert.match(matchService, /from\('matches'\)/);
  assert.match(matchService, /from\('match_results'\)/);
  assert.doesNotMatch(matchService, /\.from\('matches'\)\s*\.(insert|update|upsert|delete)/);
  assert.doesNotMatch(matchService, /\.from\('match_results'\)\s*\.(insert|update|upsert|delete)/);
});

test('multiplayer match page synchronizes with private realtime and fallback refreshes', () => {
  assert.match(matchPage, /private: true/);
  assert.match(matchPage, /event: 'room_event'/);
  assert.match(matchPage, /game_started/);
  assert.match(matchPage, /move_made/);
  assert.match(matchPage, /game_ended/);
  assert.match(matchPage, /fallbackRefreshMs/);
});

test('host starts a match and both players navigate into the game route', () => {
  assert.match(lobbyPage, /startGame/);
  assert.match(lobbyPage, /currentMatchId/);
  assert.match(lobbyPage, /navigate\(matchPath, \{ replace: true \}\)/);
  assert.match(routes, /path="\/rooms\/:roomId\/game"/);
  assert.match(routes, /MultiplayerMatchPage/);
});

test('multiplayer source contains no service-role or secret key references', () => {
  for (const source of [matchService, matchPage, lobbyPage, routes]) {
    assert.doesNotMatch(
      source,
      /service_role|service-role|sb_secret|SUPABASE_SERVICE_ROLE_KEY/i,
    );
  }
});

test('multiplayer page uses server state versions and supports terminal states', () => {
  assert.match(matchPage, /stateVersion/);
  assert.match(matchPage, /STALE_STATE/);
  assert.match(matchPage, /COMPLETED/);
  assert.match(gameView, /ABANDONED/);
  assert.match(victoryCelebration, /final result/i);
});

test('rematch requests and accepts use trusted room-operations actions', () => {
  assert.match(matchService, /rematch-request/);
  assert.match(matchService, /rematch-accept/);
  assert.match(matchService, /requestMatchRematch/);
  assert.match(matchService, /acceptMatchRematch/);
});

test('rematch UI requires two-party consent before starting', () => {
  assert.match(matchPage, /requested-by-me/);
  assert.match(matchPage, /requested-by-opponent/);
  assert.match(matchPage, /Accept Rematch/);
  assert.match(matchPage, /Waiting for Buddy/);
  assert.match(matchPage, /handleRequestRematch/);
  assert.match(matchPage, /handleAcceptRematch/);
});

test('rematch realtime events are handled and reset state for new matches', () => {
  assert.match(matchPage, /rematch_requested/);
  assert.match(matchPage, /setRematch\(\{ kind: 'idle' \}\)/);
});

test('rematch backend migration preserves old matches and uses transient consent', () => {
  const migration = readFileSync(
    new URL(
      '../supabase/migrations/20261202130828_rematch_flow.sql',
      import.meta.url,
    ),
    'utf8',
  );
  assert.match(migration, /match_rematch_requests/);
  assert.match(migration, /REMATCH_NOT_REQUESTED/);
  assert.match(migration, /REMATCH_OWN_REQUEST/);
  assert.match(migration, /security definer/i);
  assert.match(migration, /revoke all on function public\.request_match_rematch/i);
  assert.match(migration, /revoke all on function public\.accept_match_rematch/i);
});
