import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ErrorEvent } from '@sentry/nextjs';
import { createThrottle } from './throttle';

const fault = (value: string, route = '/api/cron/auth-maintenance'): ErrorEvent => ({
  type: undefined,
  exception: { values: [{ type: 'Error', value }] },
  tags: { route },
});

test('sends the same fault once in five minutes, and again after', () => {
  let at = 0;
  const maySend = createThrottle(() => at);
  assert.equal(maySend(fault('connect ECONNREFUSED')), true);
  at = 299_999;
  assert.equal(maySend(fault('connect ECONNREFUSED')), false);
  at = 300_000;
  assert.equal(maySend(fault('connect ECONNREFUSED')), true);
});

test('sends another fault, and the same fault somewhere else, at once', () => {
  const maySend = createThrottle(() => 0);
  assert.equal(maySend(fault('a')), true);
  assert.equal(maySend(fault('b')), true);
  assert.equal(maySend(fault('a', '/api/tv/pairing')), true);
});

test('remembers only so many', () => {
  const maySend = createThrottle(() => 0);
  for (let each = 0; each <= 200; each += 1) maySend(fault(`fault ${each}`));
  assert.equal(maySend(fault('fault 0')), true);
  assert.equal(maySend(fault('fault 200')), false);
});
