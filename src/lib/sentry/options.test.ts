import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ErrorEvent } from '@sentry/nextjs';
import { withEnv } from '../../../tests/support/env';
import { sentryOptions } from './options';

const DSN = 'https://abc123@127.0.0.1:9/1';
const SETTINGS = { NEXT_PUBLIC_SENTRY_DSN: DSN, NEXT_PUBLIC_SENTRY_ENVIRONMENT: 'test', NEXT_PUBLIC_SENTRY_RELEASE: 'r1' };

test('switches off every kind of collecting, and traces and replays nothing', () =>
  withEnv(SETTINGS, () => {
    const options = sentryOptions() as Record<string, unknown>;
    assert.deepEqual(options.dataCollection, {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ['user-agent'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 5,
    });
    for (const name of ['tracesSampleRate', 'replaysSessionSampleRate', 'replaysOnErrorSampleRate', 'sendDefaultPii', 'tunnel']) {
      assert.equal(options[name], undefined, name);
    }
    assert.equal(options.sendClientReports, false);
    assert.equal(options.enhanceFetchErrorMessages, false);
    assert.equal(options.dsn, DSN);
    assert.equal(options.environment, 'test');
    assert.equal(options.release, 'r1');
  }));

test('scrubs every event, then sends the same fault once', () =>
  withEnv(SETTINGS, () => {
    const { beforeSend } = sentryOptions();
    const event = (): ErrorEvent => ({
      type: undefined,
      message: 'failed for a@b.test',
      exception: { values: [{ type: 'Error', value: 'boom' }] },
    });
    assert.equal(beforeSend(event())?.message, 'failed for [email]');
    assert.equal(beforeSend(event()), null);
  }));
