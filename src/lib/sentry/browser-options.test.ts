// The browser's Sentry options, run against the real browser SDK (@sentry/browser, which the browser build
// of @sentry/nextjs is made on). Its one outgoing request is caught by a transport that sends nowhere.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import * as Sentry from '@sentry/browser';
import { browserOptions, TUNNEL } from './browser-options';

const DSN = 'https://abc123@127.0.0.1:9/1';
const env = process.env as Record<string, string | undefined>;
const made: string[] = [];
const EMAIL = ['a.guest', 'example.test'].join('@');
const SESSION = '7ef7d8b8-6fe1-4d71-80c9-44a7c3e73ba1';

before(() => {
  env.NEXT_PUBLIC_SENTRY_DSN = DSN;
  Sentry.init({
    ...browserOptions(Sentry),
    transport: () => ({
      send: async (envelope) => {
        made.push(JSON.stringify(envelope));
        return {};
      },
      flush: async () => true,
    }),
  });
});
after(async () => {
  await Sentry.close(100);
});

test('is set up with no integration that watches clicks, timers or requests, and no tracing or replay', () => {
  const client = Sentry.getClient();
  assert.ok(client);
  for (const name of ['Breadcrumbs', 'BrowserApiErrors', 'GlobalHandlers', 'BrowserTracing', 'Replay', 'Feedback']) {
    assert.equal(client.getIntegrationByName(name), undefined, name);
  }
  for (const name of ['EventFilters', 'LinkedErrors', 'Dedupe', 'HttpContext']) {
    assert.ok(client.getIntegrationByName(name), name);
  }
  const options = client.getOptions();
  assert.equal(TUNNEL, '/api/monitoring');
  assert.equal(options.tunnel, '/api/monitoring');
  assert.equal(options.tracesSampleRate, undefined);
  assert.equal(options.sendClientReports, false);
  assert.equal(options.dataCollection?.cookies, false);
  assert.equal(options.dataCollection?.userInfo, false);
});

test('makes a report with no secret in it, however the error is worded', async () => {
  Sentry.captureException(new Error(`failed for ${EMAIL} at /player/${SESSION}?token_hash=abc`));
  await Sentry.flush(500);
  const body = made.join('\n');
  assert.ok(body.includes('failed for [email]'), body.slice(0, 400));
  for (const secret of [EMAIL, SESSION, 'token_hash=abc']) assert.equal(body.includes(secret), false, secret);
});
