// src/lib/snowball.test.ts
//
// The jackpot window is a money decision, and its boundary is an off-by-one
// waiting to happen: "within X calls" has to include call X itself. These tests
// pin that boundary, in both the eligibility answer and the words the host and
// the pub TV read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPounds,
  getSnowballCallsLabel,
  getSnowballCallsRemaining,
  getSnowballWindowStatus,
  isSnowballJackpotEligible,
  isSnowballPotUnknown,
} from './snowball';

test('the window is open before the last qualifying call', () => {
  assert.equal(getSnowballWindowStatus(41, 42), 'open');
  assert.equal(isSnowballJackpotEligible(41, 42), true);
});

test('call number X itself still qualifies: X calls means within X, not before X', () => {
  assert.equal(getSnowballWindowStatus(42, 42), 'last_call');
  assert.equal(isSnowballJackpotEligible(42, 42), true);
});

test('one call past the window closes it', () => {
  assert.equal(getSnowballWindowStatus(43, 42), 'closed');
  assert.equal(isSnowballJackpotEligible(43, 42), false);
});

test('no calls yet is open, not closed', () => {
  assert.equal(getSnowballWindowStatus(0, 42), 'open');
  assert.equal(isSnowballJackpotEligible(0, 42), true);
  assert.equal(getSnowballCallsRemaining(0, 42), 42);
});

test('calls remaining never goes negative once the window has closed', () => {
  assert.equal(getSnowballCallsRemaining(50, 42), 0);
  assert.equal(getSnowballCallsRemaining(42, 42), 0);
  assert.equal(getSnowballCallsRemaining(41, 42), 1);
});

test('the label reads as a countdown, then as a warning, then as closed', () => {
  assert.equal(getSnowballCallsLabel(40, 42), '2 calls left');
  assert.equal(getSnowballCallsLabel(41, 42), '1 call left');
  assert.equal(getSnowballCallsLabel(42, 42), 'Last qualifying call');
  assert.equal(getSnowballCallsLabel(43, 42), 'Jackpot closed');
});

test('the label uses the singular for exactly one call', () => {
  // Read at arm's length from behind a bar, so "1 calls left" would be noticed.
  assert.match(getSnowballCallsLabel(41, 42), /^1 call left$/);
});

test('a pot of zero max calls is closed from the first ball, not open for ever', () => {
  assert.equal(getSnowballWindowStatus(0, 0), 'last_call');
  assert.equal(getSnowballWindowStatus(1, 0), 'closed');
});

test('whole pounds render without a decimal point', () => {
  assert.equal(formatPounds(140), '140');
  assert.equal(formatPounds(0), '0');
});

test('pence are kept when they are there, always as two digits', () => {
  // This used to read "212.5" on the pub TV and in the prize text (X13).
  assert.equal(formatPounds(212.5), '212.50');
  assert.equal(formatPounds(212.25), '212.25');
});

test('formatPounds is formatPoundsAmount without the pound sign', () => {
  assert.equal(formatPounds(1250), '1,250');
  assert.equal(formatPounds(1250.5), '1,250.50');
});

test('a non-finite amount renders as zero rather than as NaN on the pub TV', () => {
  assert.equal(formatPounds(Number.NaN), '0');
  assert.equal(formatPounds(Number.POSITIVE_INFINITY), '0');
});

test('a linked pot that has not been read blocks a Full House, whether it is loading or failed', () => {
  // Loading and failed look the same from here on purpose: either way nobody
  // has been asked whether the winner is eligible for the jackpot.
  assert.equal(isSnowballPotUnknown({ isEligibilityStage: true, potId: 'pot-1', isPotLoaded: false }), true);
});

test('a pot that has been read blocks nothing', () => {
  assert.equal(isSnowballPotUnknown({ isEligibilityStage: true, potId: 'pot-1', isPotLoaded: true }), false);
});

test('a snowball game with no pot linked still records its Full House', () => {
  assert.equal(isSnowballPotUnknown({ isEligibilityStage: true, potId: null, isPotLoaded: false }), false);
});

test('other stages and other games never wait for the pot', () => {
  assert.equal(isSnowballPotUnknown({ isEligibilityStage: false, potId: 'pot-1', isPotLoaded: false }), false);
});
