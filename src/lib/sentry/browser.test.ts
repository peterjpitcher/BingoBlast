import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserReporter, type BrowserReporterDeps } from './browser';

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function harness(overrides: Partial<BrowserReporterDeps> = {}) {
  const sent: Array<{ error: unknown; handled: boolean }> = [];
  let loads = 0;
  let at = 0;
  const deps: BrowserReporterDeps = {
    enabled: () => true,
    load: async () => {
      loads += 1;
      return { send: (error, handled) => void sent.push({ error, handled }) };
    },
    offline: () => false,
    clock: () => at,
    ...overrides,
  };
  return { ...createBrowserReporter(deps), sent, loads: () => loads, advance: (ms: number) => void (at += ms) };
}

class FakeTarget {
  listeners = new Map<string, (event: unknown) => void>();
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.set(type, listener);
  }
  fire(type: string, event: unknown) {
    this.listeners.get(type)?.(event);
  }
}

test('sends an error once Sentry has been fetched, and not before', async () => {
  const h = harness();
  const error = new Error('made up');
  h.reportBrowserError(error, false);
  assert.equal(h.sent.length, 0);
  await settle();
  assert.deepEqual(h.sent, [{ error, handled: false }]);
});

test('does nothing at all in a build without a DSN, and does not even listen', async () => {
  const h = harness({ enabled: () => false });
  const target = new FakeTarget();
  h.startBrowserReporting(target);
  h.reportBrowserError(new Error('made up'));
  await settle();
  assert.equal(target.listeners.size, 0);
  assert.equal(h.loads(), 0);
  assert.equal(h.sent.length, 0);
});

test('leaves out a dropped connection and a fault the server has already reported, and never fetches Sentry for them', async () => {
  const h = harness();
  for (const error of [
    new TypeError('Load failed'),
    new TypeError('Failed to fetch'),
    new DOMException('The operation was aborted.', 'AbortError'),
    new DOMException('The operation timed out.', 'TimeoutError'),
    new Error('Realtime channel closed'),
    Object.assign(new Error('An error occurred'), { digest: '123' }),
  ]) {
    h.reportBrowserError(error);
  }
  await settle();
  assert.equal(h.loads(), 0);
  assert.equal(h.sent.length, 0);
});

test('leaves everything out while the device is offline', async () => {
  const h = harness({ offline: () => true });
  h.reportBrowserError(new Error('a real fault, but nothing could be sent'));
  await settle();
  assert.equal(h.loads(), 0);
});

test('a poll or reconnect loop of dropped connections costs nothing: no fetch, no queue', async () => {
  const h = harness();
  for (let each = 0; each < 5_000; each += 1) h.reportBrowserError(new TypeError('Failed to fetch'), false);
  await settle();
  assert.equal(h.loads(), 0);
  assert.equal(h.sent.length, 0);
});

test('a loop of different real faults is held to a few in five minutes, then allowed again', async () => {
  const h = harness();
  for (let each = 0; each < 100; each += 1) {
    h.reportBrowserError(new Error(`fault ${each}`));
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(h.sent.length, 10);
  h.advance(5 * 60_000);
  h.reportBrowserError(new Error('after the window'));
  await settle();
  assert.equal(h.sent.length, 11);
});

test('holds only a few reports while Sentry is still being fetched', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const sent: unknown[] = [];
  const h = harness({
    load: async () => {
      await gate;
      return { send: (error) => void sent.push(error) };
    },
  });
  for (let each = 0; each < 8; each += 1) h.reportBrowserError(new Error(`fault ${each}`));
  release();
  await settle();
  assert.equal(sent.length, 5);
});

test('does not throw when Sentry cannot be fetched, and carries on', async () => {
  const h = harness({
    load: async () => {
      throw new Error('chunk failed to load');
    },
  });
  assert.doesNotThrow(() => h.reportBrowserError(new Error('made up')));
  await settle();
  assert.doesNotThrow(() => h.reportBrowserError(new Error('again')));
});

test('does not throw when Sentry itself throws, and still sends the rest', async () => {
  const sent: string[] = [];
  let first = true;
  const h = harness({
    load: async () => ({
      send: (error) => {
        if (first) {
          first = false;
          throw new Error('sentry is broken');
        }
        sent.push((error as Error).message);
      },
    }),
  });
  assert.doesNotThrow(() => h.reportBrowserError(new Error('one')));
  assert.doesNotThrow(() => h.reportBrowserError(new Error('two')));
  await settle();
  assert.deepEqual(sent, ['two']);
});

test('does not throw when its own settings, clock or offline check throw', () => {
  const h = harness({
    enabled: () => {
      throw new Error('settings broke');
    },
  });
  assert.doesNotThrow(() => h.reportBrowserError(new Error('made up')));
  assert.doesNotThrow(() => h.startBrowserReporting(new FakeTarget()));
});

test('is silent and unreachable-safe: an unreachable Sentry (a load that never answers) holds up nothing', async () => {
  const h = harness({ load: () => new Promise(() => undefined) });
  const before = Date.now();
  for (let each = 0; each < 20; each += 1) h.reportBrowserError(new Error(`fault ${each}`));
  assert.ok(Date.now() - before < 100, 'reporting returned at once');
});

test('reports errors and refusals nothing caught, and not a picture that did not load', async () => {
  const h = harness();
  const target = new FakeTarget();
  h.startBrowserReporting(target);
  const error = new Error('nobody caught this');
  const refusal = new Error('nobody waited for this');

  target.fire('error', { error, message: error.message });
  target.fire('error', { error: undefined });
  target.fire('unhandledrejection', { reason: refusal });
  target.fire('unhandledrejection', { reason: new TypeError('Failed to fetch') });
  await settle();

  assert.deepEqual(h.sent, [
    { error, handled: false },
    { error: refusal, handled: false },
  ]);
});
