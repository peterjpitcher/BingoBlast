// src/lib/retrying-read.test.ts
//
// The host's winners lists used to fail silently and show a wrong count. These
// pin the retry: after 2, 4 and 8 seconds, then every 8 until it answers; the
// failing flag on the way in and out; and that an older read never lands on
// top of a newer one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRetryingRead, RETRY_DELAYS_MS } from './retrying-read';

class FakeTimers {
  private nextId = 1;
  pending = new Map<number, { fn: () => void; ms: number }>();

  setTimer = (fn: () => void, ms: number): number => {
    const id = this.nextId++;
    this.pending.set(id, { fn, ms });
    return id;
  };

  clearTimer = (id: number): void => {
    this.pending.delete(id);
  };

  delays(): number[] {
    return [...this.pending.values()].map((t) => t.ms);
  }

  /** Fires every waiting timer and lets the reads they start finish. */
  async fire(): Promise<void> {
    const timers = [...this.pending.values()];
    this.pending.clear();
    timers.forEach((t) => t.fn());
    await flush();
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

test('retries after 2, 4 and 8 seconds, then every 8, while the read fails', async () => {
  const timers = new FakeTimers();
  const changes: boolean[] = [];
  const read = createRetryingRead({
    read: async () => false,
    onFailingChange: (f) => changes.push(f),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  await read.run();
  const seen: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    seen.push(...timers.delays());
    await timers.fire();
  }
  assert.deepEqual(seen, [2000, 4000, 8000, 8000, 8000]);
  assert.deepEqual(changes, [true], 'says it is failing once, not on every retry');
  assert.deepEqual(RETRY_DELAYS_MS, [2000, 4000, 8000]);
});

test('recovers: the failing flag clears, the retries stop and the next failure starts from 2 seconds', async () => {
  const timers = new FakeTimers();
  const changes: boolean[] = [];
  let ok = false;
  const read = createRetryingRead({
    read: async () => ok,
    onFailingChange: (f) => changes.push(f),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  await read.run();
  await timers.fire();
  assert.deepEqual(timers.delays(), [4000]);
  ok = true;
  await timers.fire();
  assert.deepEqual(changes, [true, false]);
  assert.equal(timers.pending.size, 0, 'no retry once it has answered');
  ok = false;
  await read.run();
  assert.deepEqual(timers.delays(), [2000], 'a later failure starts the backoff again');
});

test('a rejected read counts as a failure', async () => {
  const timers = new FakeTimers();
  const changes: boolean[] = [];
  const read = createRetryingRead({
    read: async () => {
      throw new TypeError('Load failed');
    },
    onFailingChange: (f) => changes.push(f),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  await read.run();
  assert.deepEqual(changes, [true]);
  assert.deepEqual(timers.delays(), [2000]);
});

test('a read started by hand replaces the waiting retry rather than adding one', async () => {
  const timers = new FakeTimers();
  const read = createRetryingRead({
    read: async () => false,
    onFailingChange: () => undefined,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  await read.run();
  await read.run();
  assert.equal(timers.pending.size, 1);
});

test('an older read never lands on top of a newer one', async () => {
  const timers = new FakeTimers();
  const applied: string[] = [];
  const answers: Array<(value: boolean) => void> = [];
  const labels = ['old', 'new'];
  let calls = 0;
  const read = createRetryingRead({
    read: (isCurrent) => {
      const label = labels[calls++];
      return new Promise<boolean>((resolve) => {
        answers.push((value) => {
          if (isCurrent()) applied.push(label);
          resolve(value);
        });
      });
    },
    onFailingChange: () => undefined,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const first = read.run();
  const second = read.run();
  answers[1](true);
  await second;
  answers[0](false);
  await first;
  assert.deepEqual(applied, ['new'], 'the old answer is dropped');
  assert.equal(timers.pending.size, 0, 'and its failure schedules no retry');
});

test('cancel drops the waiting retry and the read in flight, and run still works after it', async () => {
  const timers = new FakeTimers();
  const changes: boolean[] = [];
  let resolveRead: (value: boolean) => void = () => undefined;
  const read = createRetryingRead({
    read: () => new Promise<boolean>((resolve) => (resolveRead = resolve)),
    onFailingChange: (f) => changes.push(f),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const inFlight = read.run();
  read.cancel();
  resolveRead(false);
  await inFlight;
  assert.equal(timers.pending.size, 0);
  assert.deepEqual(changes, []);
  const again = read.run();
  resolveRead(false);
  await again;
  assert.deepEqual(changes, [true]);
});
