// The server's start. Run in the real process with no DSN, and with one: the wrappers must do nothing in
// the first case and must not throw in either.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Sentry from '@sentry/nextjs';
import { withEnv } from '../tests/support/env';
import { createInstrumentation } from './lib/sentry/instrumentation-hooks';
import { onRequestError, register } from './instrumentation';

const thrown = [
  new Error('made up'),
  { path: '/player/abc', method: 'GET', headers: {} },
  { routerKind: 'App Router', routePath: '/player/[sessionId]', routeType: 'render', renderSource: 'react-server-components', revalidateReason: undefined },
] as const satisfies Parameters<typeof onRequestError>;

test('without a DSN, starts nothing and passes nothing on', () =>
  withEnv({ NEXT_PUBLIC_SENTRY_DSN: undefined, NODE_ENV: 'production' }, async () => {
    await assert.doesNotReject(register());
    await assert.doesNotReject(async () => onRequestError(...thrown));
    assert.equal(Sentry.getClient(), undefined, 'Sentry was never started');
  }));

test('with a DSN outside production, the same: nothing', () =>
  withEnv({ NEXT_PUBLIC_SENTRY_DSN: 'https://abc123@127.0.0.1:9/1', NODE_ENV: 'development' }, async () => {
    await assert.doesNotReject(register());
    await assert.doesNotReject(async () => onRequestError(...thrown));
    assert.equal(Sentry.getClient(), undefined, 'Sentry was never started');
  }));

test('with a malformed DSN in production, the same: nothing, and no throw', () =>
  withEnv({ NEXT_PUBLIC_SENTRY_DSN: 'definitely not a dsn', NODE_ENV: 'production' }, async () => {
    await assert.doesNotReject(register());
    await assert.doesNotReject(async () => onRequestError(...thrown));
    assert.equal(Sentry.getClient(), undefined, 'Sentry was never started');
  }));

// The hooks with their dependencies handed in, so the paths that need a DSN run without starting Sentry.
function hooksWith(overrides: { enabled?: () => boolean; start?: () => void; capture?: (...args: unknown[]) => unknown } = {}) {
  const calls = { start: 0, capture: [] as unknown[][], loads: 0 };
  const hooks = createInstrumentation({
    enabled: overrides.enabled ?? (() => true),
    loadServer: async () => {
      calls.loads += 1;
      return {
        startServerReporting: () => {
          calls.start += 1;
          overrides.start?.();
        },
        captureRequestError: ((...args: unknown[]) => {
          calls.capture.push(args);
          return overrides.capture?.(...args);
        }) as never,
      };
    },
  });
  return { hooks, calls };
}

test('with reporting on, starts Sentry once and passes a thrown error on', async () => {
  const { hooks, calls } = hooksWith();
  await hooks.register();
  await hooks.onRequestError(...thrown);
  assert.equal(calls.start, 1);
  assert.deepEqual(calls.capture, [[...thrown]]);
});

test('with reporting off, neither fetches nor starts anything', async () => {
  const { hooks, calls } = hooksWith({ enabled: () => false });
  await hooks.register();
  await hooks.onRequestError(...thrown);
  assert.deepEqual({ loads: calls.loads, start: calls.start, capture: calls.capture.length }, { loads: 0, start: 0, capture: 0 });
});

test('the app still starts and still answers when Sentry cannot start, cannot capture, or cannot be fetched', async () => {
  const broken = hooksWith({
    start: () => {
      throw new Error('sentry is broken');
    },
    capture: () => {
      throw new Error('sentry is broken');
    },
  });
  await assert.doesNotReject(broken.hooks.register());
  await assert.doesNotReject(async () => broken.hooks.onRequestError(...thrown));

  const unfetchable = createInstrumentation({
    enabled: () => true,
    loadServer: async () => {
      throw new Error('chunk failed to load');
    },
  });
  await assert.doesNotReject(unfetchable.register());
  await assert.doesNotReject(async () => unfetchable.onRequestError(...thrown));

  const settingsBroken = createInstrumentation({
    enabled: () => {
      throw new Error('settings broke');
    },
    loadServer: async () => {
      throw new Error('never reached');
    },
  });
  await assert.doesNotReject(settingsBroken.register());
  await assert.doesNotReject(async () => settingsBroken.onRequestError(...thrown));
});

test('a capture that rejects is swallowed too', async () => {
  const { hooks } = hooksWith({ capture: () => Promise.reject(new Error('rejected')) });
  await assert.doesNotReject(async () => hooks.onRequestError(...thrown));
});
