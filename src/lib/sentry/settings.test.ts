import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withEnv } from '../../../tests/support/env';
import { getSentrySettings, isSentryDsn, readSentryLabels } from './settings';

const DSN = 'https://abc123@127.0.0.1:9/1';

test('on only with a well-formed DSN in a production build', () =>
  withEnv({ NEXT_PUBLIC_SENTRY_DSN: DSN, NODE_ENV: 'production', NEXT_PUBLIC_SENTRY_ENVIRONMENT: undefined }, () => {
    assert.deepEqual(
      { ...getSentrySettings() },
      { enabled: true, dsn: DSN, environment: 'local', release: undefined },
    );
  }));

for (const mode of ['development', 'test']) {
  test(`off with a DSN in a ${mode} build`, () =>
    withEnv({ NEXT_PUBLIC_SENTRY_DSN: DSN, NODE_ENV: mode }, () => {
      assert.equal(getSentrySettings().enabled, false);
    }));
}

for (const value of ['', 'not a url', 'http://abc123@host/1', 'https://host/1', 'https://a:b@host/1', 'https://abc123@host/x', 'https://abc123@host']) {
  test(`off, and no throw, for ${JSON.stringify(value)} in production`, () =>
    withEnv({ NEXT_PUBLIC_SENTRY_DSN: value, NODE_ENV: 'production' }, () => {
      const settings = getSentrySettings();
      assert.equal(settings.enabled, false);
      assert.equal(settings.dsn, undefined);
    }));
}

test('off when no DSN is set at all', () =>
  withEnv({ NEXT_PUBLIC_SENTRY_DSN: undefined, NODE_ENV: 'production' }, () => {
    assert.equal(getSentrySettings().enabled, false);
  }));

test('reads the labels the build put in', () =>
  withEnv({ NEXT_PUBLIC_SENTRY_ENVIRONMENT: 'production', NEXT_PUBLIC_SENTRY_RELEASE: 'abc' }, () => {
    const settings = getSentrySettings();
    assert.equal(settings.environment, 'production');
    assert.equal(settings.release, 'abc');
  }));

test('accepts the usual form of a DSN', () => {
  assert.equal(isSentryDsn('https://key@o1.ingest.sentry.io/123'), true);
});

test('labels name the deploy, and fall back to local with no release', () => {
  assert.deepEqual(readSentryLabels({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: 'abc' }), {
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: 'preview',
    NEXT_PUBLIC_SENTRY_RELEASE: 'abc',
  });
  assert.deepEqual(readSentryLabels({}), { NEXT_PUBLIC_SENTRY_ENVIRONMENT: 'local', NEXT_PUBLIC_SENTRY_RELEASE: '' });
});
