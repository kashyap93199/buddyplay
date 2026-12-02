import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const matchService = readFileSync(
  new URL('../src/features/matches/matchService.ts', import.meta.url),
  'utf8',
);
const matchPage = readFileSync(
  new URL('../src/pages/MultiplayerTicTacToePage.tsx', import.meta.url),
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
  assert.match(routes, /MultiplayerTicTacToePage/);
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
  assert.match(matchPage, /ABANDONED/);
  assert.match(matchPage, /final result/i);
});
