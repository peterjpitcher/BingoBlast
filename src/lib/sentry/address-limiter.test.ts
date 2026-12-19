import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAddressLimiter } from './address-limiter';

test('refuses the call after the limit, per address, and starts again after the window', () => {
  let at = 0;
  const limiter = createAddressLimiter({ limit: 2, windowMs: 1_000, clock: () => at });
  assert.deepEqual([limiter.allow('a'), limiter.allow('a'), limiter.allow('a')], [true, true, false]);
  assert.equal(limiter.allow('b'), true);
  at = 1_000;
  assert.equal(limiter.allow('a'), true);
});

test('counts callers with no address together', () => {
  const limiter = createAddressLimiter({ limit: 1, windowMs: 1_000, clock: () => 0 });
  assert.equal(limiter.allow(null), true);
  assert.equal(limiter.allow(null), false);
});

test('holds only so many addresses, dropping the expired and then the oldest', () => {
  let at = 0;
  const limiter = createAddressLimiter({ limit: 1, windowMs: 1_000, mostAddresses: 3, clock: () => at });
  for (const each of ['a', 'b', 'c']) limiter.allow(each);
  limiter.allow('d'); // full, nothing expired: 'a' is dropped, so it is let in again
  assert.equal(limiter.allow('a'), true);
  assert.equal(limiter.allow('c'), false);
  at = 5_000; // everything expired
  assert.equal(limiter.allow('c'), true);
});
