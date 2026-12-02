import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_LENGTH,
  sanitizeRoomCodeInput,
} from '../src/features/rooms/validation.ts';

test('room codes are exactly six uppercase unambiguous characters', () => {
  assert.equal(ROOM_CODE_LENGTH, 6);
  for (const code of ['ABC234', 'ZZZZZZ', '234567', 'HJKMNP']) {
    assert.equal(isValidRoomCode(code), true, code);
  }
  for (const code of ['', 'ABC23', 'ABC2345', 'ABC20O', 'abc23I', 'ABC 34']) {
    assert.equal(isValidRoomCode(code), false, code);
  }
});

test('room code normalization trims and uppercases only', () => {
  assert.equal(normalizeRoomCode('  abc234  '), 'ABC234');
});

test('room code input removes ambiguous and non-alphanumeric characters', () => {
  assert.equal(sanitizeRoomCodeInput(' ab-c0o1i2!3 '), 'ABC23');
  assert.equal(sanitizeRoomCodeInput('abcdef'), 'ABCDEF');
  assert.equal(sanitizeRoomCodeInput('ABCDEFG'), 'ABCDEF');
});

const roomService = readFileSync(
  new URL('../src/features/rooms/roomService.ts', import.meta.url),
  'utf8',
);

test('browser room mutations use the trusted room-operations function', () => {
  assert.match(roomService, /functions\.invoke<RoomResponse>\(\s*'room-operations'/);
  for (const action of ['create', 'join', 'leave', 'start', 'heartbeat']) {
    assert.match(roomService, new RegExp(`action: '${action}'`));
  }
});

test('frontend source contains no service-role or secret key references', () => {
  const sourceFiles = [
    '../src/features/rooms/roomService.ts',
    '../src/features/lobby/RoomLobbyProvider.tsx',
    '../src/services/supabase/client.ts',
  ];

  for (const file of sourceFiles) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /service_role|service-role|sb_secret|SUPABASE_SERVICE_ROLE_KEY/i);
  }
});
