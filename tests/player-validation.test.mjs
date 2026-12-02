import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISPLAY_NAME_MAX_LENGTH,
  validateDisplayName,
} from '../src/features/player/validation.ts';

test('display name maximum is 20 characters', () => {
  assert.equal(DISPLAY_NAME_MAX_LENGTH, 20);
});

test('rejects empty and whitespace-only names', () => {
  for (const input of ['', ' ', '   \t  ']) {
    const result = validateDisplayName(input);
    assert.equal(result.valid, false);
    if (!result.valid) assert.match(result.error, /Enter a display name/);
  }
});

test('trims and accepts a normal name', () => {
  assert.deepEqual(validateDisplayName('  Asha  '), {
    valid: true,
    value: 'Asha',
  });
});

test('accepts exactly 20 Unicode code points', () => {
  const result = validateDisplayName('😀'.repeat(20));
  assert.deepEqual(result, { valid: true, value: '😀'.repeat(20) });
});

test('rejects 21 Unicode code points', () => {
  const result = validateDisplayName('😀'.repeat(21));
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.error, /20 characters or fewer/);
});

test('rejects control characters', () => {
  const result = validateDisplayName('Asha\u0000');
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.error, /cannot use/);
});

test('accepts letters, numbers, spaces, and common punctuation', () => {
  assert.deepEqual(validateDisplayName('Player_2!'), {
    valid: true,
    value: 'Player_2!',
  });
});
