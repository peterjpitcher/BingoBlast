import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isConnectionFault, isRefusalMessage } from './expected';

test('a dropped connection is a connection fault, in every browser\'s words', () => {
  const faults: unknown[] = [
    new TypeError('Failed to fetch'),
    new TypeError('Load failed'),
    new TypeError('NetworkError when attempting to fetch resource.'),
    new Error('The network connection was lost.'),
    new Error('The Internet connection appears to be offline.'),
    new TypeError('fetch failed'),
    new DOMException('The operation was aborted.', 'AbortError'),
    new DOMException('The operation timed out.', 'TimeoutError'),
    new Error('WebSocket is closed before the connection is established.'),
    new Error('Realtime channel closed'),
    'CHANNEL_ERROR',
    'TIMED_OUT',
    // The shape Supabase's client returns for a failed read.
    { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' },
    // What a failed WebSocket rejects with.
    new Event('error'),
  ];
  for (const fault of faults) assert.equal(isConnectionFault(fault), true, String((fault as { message?: string })?.message ?? fault));
});

test('a real fault is not a connection fault', () => {
  const faults: unknown[] = [
    new TypeError("Cannot read properties of undefined (reading 'id')"),
    new Error('Unexpected end of JSON input'),
    new RangeError('Maximum call stack size exceeded'),
    'something else',
    undefined,
    null,
    42,
  ];
  for (const fault of faults) assert.equal(isConnectionFault(fault), false, String(fault));
});

test('the host actions saying no on purpose are refusals', () => {
  for (const message of [
    'too_soon:350',
    'not_controller',
    'stage_mismatch',
    'refused: stage_already_won',
    'retry absorbed: already at stage 2, nothing written',
    'not the controller',
    'heartbeat matched no row: control was taken over',
    'already settled for this game, pot left unchanged',
  ]) {
    assert.equal(isRefusalMessage(message), true, message);
  }
});

test('a fault nobody expected is not a refusal', () => {
  for (const message of [
    'connection terminated unexpectedly',
    'invalid_sequence',
    'attempt_required',
    'request_id_reused',
    'Game read returned no row and no error',
    'toomuch',
  ]) {
    assert.equal(isRefusalMessage(message), false, message);
  }
});
