// src/lib/explain-unreachable.test.ts
//
// A signed-out host used to be told to check the connection, for ever. These
// pin which of Auth's answers mean "signed out" and which keep the connection
// message, including Auth itself being unreachable or too slow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  explainUnreachable,
  isSignedOutAnswer,
  SIGNED_OUT_MESSAGE,
  type UserAnswer,
} from './explain-unreachable';

const FALLBACK = 'Could not reach the server to call the next number. Check the connection and tap again.';

const answering = (answer: UserAnswer) => ({ getUser: async () => answer });

test('no session in the browser is signed out', () => {
  assert.equal(
    isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthSessionMissingError', status: 400 } }),
    true,
  );
});

test('Auth answering 401 or 403 is signed out', () => {
  assert.equal(isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthApiError', status: 401 } }), true);
  assert.equal(isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthApiError', status: 403 } }), true);
});

test('a stored session Auth refuses to refresh is signed out', () => {
  assert.equal(
    isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthApiError', status: 400, code: 'refresh_token_not_found' } }),
    true,
  );
});

test('no user and no error is signed out', () => {
  assert.equal(isSignedOutAnswer({ data: { user: null }, error: null }), true);
  assert.equal(isSignedOutAnswer({ data: null, error: null }), true);
});

test('a signed-in user is not signed out', () => {
  assert.equal(isSignedOutAnswer({ data: { user: { id: 'u1' } }, error: null }), false);
});

test('Auth unreachable, or failing, is not signed out', () => {
  // What auth-js returns when the fetch itself fails (the network is down).
  assert.equal(isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 0 } }), false);
  assert.equal(isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 503 } }), false);
  assert.equal(isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthApiError', status: 429, code: 'over_request_rate_limit' } }), false);
  assert.equal(isSignedOutAnswer({ data: { user: null }, error: { name: 'AuthApiError', status: 500 } }), false);
});

test('explainUnreachable gives the signed-out message when signed out', async () => {
  const message = await explainUnreachable(
    answering({ data: { user: null }, error: { name: 'AuthSessionMissingError', status: 400 } }),
    FALLBACK,
  );
  assert.equal(message, SIGNED_OUT_MESSAGE);
});

test('explainUnreachable keeps the connection message when signed in', async () => {
  assert.equal(await explainUnreachable(answering({ data: { user: { id: 'u1' } }, error: null }), FALLBACK), FALLBACK);
});

test('explainUnreachable keeps the connection message when Auth is unreachable too', async () => {
  const message = await explainUnreachable(
    answering({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 0 } }),
    FALLBACK,
  );
  assert.equal(message, FALLBACK);
});

test('explainUnreachable keeps the connection message when the check throws', async () => {
  const throwing = {
    getUser: async (): Promise<UserAnswer> => {
      throw new TypeError('Load failed');
    },
  };
  assert.equal(await explainUnreachable(throwing, FALLBACK), FALLBACK);
});

test('explainUnreachable does not wait on a check that never answers', async () => {
  const hanging = { getUser: () => new Promise<UserAnswer>(() => undefined) };
  const started = Date.now();
  assert.equal(await explainUnreachable(hanging, FALLBACK, 20), FALLBACK);
  assert.ok(Date.now() - started < 1000, 'gave up at the timeout');
});
