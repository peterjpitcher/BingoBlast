import assert from 'node:assert/strict';
import test from 'node:test';
import { getBoardCellState } from './number-board';

const cell = (isSelected: boolean, isCalled: boolean, isLastCalled = false): { className: string; label: string } =>
  getBoardCellState({ isSelected, isCalled, isLastCalled });

test('a tapped number says whether it was called', () => {
  assert.equal(cell(true, true).label, 'selected, called');
  assert.equal(cell(true, false).label, 'selected, NOT called');
});

test('a tapped number that was not called is the only one in the danger colour', () => {
  assert.match(cell(true, false).className, /bg-anchor-danger/);
  for (const other of [cell(true, true), cell(false, true), cell(false, false), cell(false, true, true)]) {
    assert.doesNotMatch(other.className, /danger/);
  }
});

test('the last ball is marked until it is tapped', () => {
  assert.equal(cell(false, true, true).label, 'last ball called');
  assert.equal(cell(true, true, true).label, 'selected, called');
});

test('every other number is called or not called', () => {
  assert.equal(cell(false, true).label, 'called');
  assert.equal(cell(false, false).label, 'not called');
});
