// A saved 0 must stay 0 when a pot is reopened (admin tidy, slice 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEW_POT_FIGURES, potFormDefaults } from './pot-form-defaults';

test('a new pot starts with the standard figures', () => {
  assert.deepEqual(potFormDefaults(null), NEW_POT_FIGURES);
  assert.deepEqual(potFormDefaults(undefined), NEW_POT_FIGURES);
  assert.deepEqual(NEW_POT_FIGURES, {
    current_jackpot_amount: 200,
    current_max_calls: 48,
    base_jackpot_amount: 200,
    base_max_calls: 48,
    jackpot_increment: 20,
    calls_increment: 2,
  });
});

test('every saved 0 is shown as 0, not replaced by the default', () => {
  const zeros = {
    current_jackpot_amount: 0,
    current_max_calls: 0,
    base_jackpot_amount: 0,
    base_max_calls: 0,
    jackpot_increment: 0,
    calls_increment: 0,
  };
  assert.deepEqual(potFormDefaults(zeros), zeros);
});

test('saved figures are kept, and only a missing one falls back', () => {
  const defaults = potFormDefaults({
    current_jackpot_amount: 340.5,
    jackpot_increment: 0,
    calls_increment: 5,
  });
  assert.equal(defaults.current_jackpot_amount, 340.5);
  assert.equal(defaults.jackpot_increment, 0);
  assert.equal(defaults.calls_increment, 5);
  assert.equal(defaults.base_max_calls, 48, 'a figure the pot does not have falls back');
});
