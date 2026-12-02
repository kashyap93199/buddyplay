import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const serviceSource = readFileSync(
  new URL('../src/features/player/playerService.ts', import.meta.url),
  'utf8',
);

test('player writes preserve column-scoped grants by avoiding upsert', () => {
  assert.doesNotMatch(
    serviceSource,
    /\.upsert\s*\(/,
    'players must use scoped inserts/updates; upsert requires broader table privileges',
  );
});

test('player inserts include only id and display_name', () => {
  assert.match(
    serviceSource,
    /\.insert\(\{ id: userId, display_name: validName \}\)/,
  );
});

test('player updates are constrained to the authenticated user id', () => {
  const updateCalls = serviceSource.match(/\.update\(/g) ?? [];
  const ownedUpdates = serviceSource.match(/\.update\([\s\S]*?\.eq\('id', (?:userId|playerId)\)/g) ?? [];

  assert.ok(updateCalls.length > 0);
  assert.equal(ownedUpdates.length, updateCalls.length);
});

test('identity restoration validates the stored auth user instead of trusting local state', () => {
  assert.match(serviceSource, /await supabase\.auth\.getUser\(\)/);
  assert.match(serviceSource, /user_not_found/);
  assert.match(serviceSource, /signOut\(\{ scope: 'local' \}\)/);
});

test('orphaned anonymous identities recover and retry only once', () => {
  assert.match(serviceSource, /candidate\.code === '23503'/);
  assert.match(serviceSource, /startAnonymousSession\('save display name retry'\)/);
  assert.match(serviceSource, /retry exactly once/);
});

test('invalid refresh sessions are cleared rather than repeatedly restored', () => {
  assert.match(serviceSource, /refresh_token_not_found/);
  assert.match(serviceSource, /session_not_found/);
  assert.match(serviceSource, /isInvalidSessionError\(sessionError\)/);
});

test('identity diagnostics exclude session objects, tokens, and display names', () => {
  assert.doesNotMatch(serviceSource, /console\.(log|debug)\(/);
  const loggingBlocks = serviceSource.match(/logIdentityFailure\([\s\S]*?\);/g) ?? [];
  assert.ok(loggingBlocks.length > 0);
  for (const block of loggingBlocks) {
    assert.doesNotMatch(block, /access_token|refresh_token|sessionData|displayName/);
  }
});

test('transient auth validation failures do not destroy the stored session', () => {
  assert.match(
    serviceSource,
    /if \(isInvalidSessionError\(error\)\) \{[\s\S]*?await clearInvalidLocalSession\(operation\);\n    return null;[\s\S]*?throw new Error\(\n    'We could not verify your temporary player\. Please try again\.',/,
  );
});
