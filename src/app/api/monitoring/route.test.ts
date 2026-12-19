import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { withEnv } from '../../../../tests/support/env';
import { GET, POST } from './route';

const DSN = 'https://abc123@sentry.example.invalid/1';
const realFetch = globalThis.fetch;
let outside: Array<{ address: string; init: RequestInit | undefined }> = [];
let outsideAnswer: () => Promise<Response>;
let caller = 0;

beforeEach(() => {
  outside = [];
  outsideAnswer = async () => new Response('{}', { status: 200 });
  // Nothing in this file reaches the network: every call out lands here.
  globalThis.fetch = (async (address: string | URL | Request, init?: RequestInit) => {
    outside.push({ address: String(address), init });
    return outsideAnswer();
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const on = <T>(run: () => Promise<T>) => withEnv({ NEXT_PUBLIC_SENTRY_DSN: DSN, NODE_ENV: 'production' }, run);

function report(body: string, headers: Record<string, string> = {}): Promise<Response> {
  caller += 1;
  return POST(
    new Request('https://bingo.example.invalid/api/monitoring', {
      method: 'POST',
      body,
      headers: { cookie: 'sb-session=made-up', referer: 'https://bingo.example.invalid/player/abc', 'x-forwarded-for': `198.51.100.${caller}`, ...headers },
    }),
  );
}
const envelope = (dsn: string) => `${JSON.stringify({ dsn })}\n{"type":"event"}\n{"message":"made up"}`;

test('passes a report to our own Sentry project, with no cookie, page or address of the caller', () =>
  on(async () => {
    assert.equal((await report(envelope(DSN))).status, 200);
    const [call] = outside;
    assert.ok(call);
    assert.ok(call.address.startsWith('https://sentry.example.invalid/api/1/envelope/'), call.address);
    const headers = JSON.stringify([...new Headers(call.init?.headers)]);
    for (const part of ['sb-session', '198.51.100', '/player/']) assert.equal(headers.includes(part), false, part);
    assert.equal(await new Response(call.init?.body as BodyInit).text(), envelope(DSN));
  }));

test('refuses a report for another project, and one that is no report', () =>
  on(async () => {
    assert.equal((await report(envelope('https://abc123@other.example.invalid/2'))).status, 403);
    assert.equal((await report('not a report')).status, 400);
    assert.equal((await report('')).status, 400);
    assert.equal(outside.length, 0);
  }));

test('answers 204 and sends nothing while error reporting is off, with no sign-in asked for', () =>
  withEnv({ NEXT_PUBLIC_SENTRY_DSN: undefined, NODE_ENV: 'production' }, async () => {
    const answer = await report(envelope(DSN));
    assert.equal(answer.status, 204);
    assert.equal(answer.headers.get('cache-control'), 'no-store');
    assert.equal(outside.length, 0);
  }));

test('refuses a report that is too large, whatever length it claims', () =>
  on(async () => {
    assert.equal((await report(`${envelope(DSN)}${'x'.repeat(200_000)}`)).status, 413);
    assert.equal((await report(envelope(DSN), { 'content-length': '900000' })).status, 413);
    assert.equal(outside.length, 0);
  }));

test('refuses the 61st report in a minute from one address', () =>
  on(async () => {
    const one = { 'x-forwarded-for': '203.0.113.9' };
    for (let each = 0; each < 60; each += 1) assert.equal((await report(envelope(DSN), one)).status, 200);
    const refused = await report(envelope(DSN), one);
    assert.equal(refused.status, 429);
    assert.equal(refused.headers.get('retry-after'), '60');
  }));

test('answers plainly when Sentry cannot be reached', () =>
  on(async () => {
    outsideAnswer = async () => {
      throw new Error('no route to host');
    };
    assert.equal((await report(envelope(DSN))).status, 502);
  }));

test('serves POST only', () => {
  const answer = GET();
  assert.equal(answer.status, 405);
  assert.equal(answer.headers.get('allow'), 'POST');
});
