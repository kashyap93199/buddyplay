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
