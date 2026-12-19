import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';
import { scrubBreadcrumb, scrubEvent, scrubRecord, scrubText } from './scrub';

// Every value here is made up and matches no real account, key or person.
const SESSION = '7ef7d8b8-6fe1-4d71-80c9-44a7c3e73ba1';
const GAME = '0b6f2f4e-1c1e-4a55-9d3a-3f0f6a1b2c3d';
const INVITE_TOKEN = 'inviteTokenMadeUpForTestsOnly1234567890abcdef';
const HASH = 'f3a9c1d27b8e4455aa10c2d9e7b6f0a1c3d5e7f9b1a2c4d6e8f0a1b2c3d4e5f6';
const JWT = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJ0ZXN0In0', 'c2lnbmF0dXJlLW1hZGUtdXA'].join('.');

test('takes the query and the fragment off every address, keeping the path', () => {
  assert.equal(scrubText('GET https://bingo.example.test/auth/confirm?token_hash=abc&type=recovery failed'), 'GET https://bingo.example.test/auth/confirm failed');
  assert.equal(scrubText(`at /invite#t=${INVITE_TOKEN} here`), 'at /invite here');
  assert.equal(scrubText('https://bingo.example.test/play?s=x'), 'https://bingo.example.test/play');
});

test('takes an invite token out of text even with no address round it', () => {
  const text = scrubText(`link was #t=${INVITE_TOKEN} and then`);
  assert.doesNotMatch(text, /inviteToken/);
  assert.match(text, /#t=\[redacted\]/);
});

test('masks every uuid, which is how a session, game or winner is named', () => {
  const text = scrubText(`/player/${SESSION} and /host/${SESSION}/${GAME} and key (id)=(${GAME})`);
  assert.equal(text.includes(SESSION), false);
  assert.equal(text.includes(GAME), false);
  assert.match(text, /\/player\/\[uuid\]/);
  assert.match(text, /\/host\/\[uuid\]\/\[uuid\]/);
});

test('masks the code a pub TV shows while pairing', () => {
  assert.equal(scrubText('pairing code 123456 expired'), 'pairing code [redacted] expired');
  assert.equal(scrubText('code=654321'), 'code=[redacted]');
  assert.equal(scrubText('error_code=190 kept'), 'error_code=190 kept');
});

test('masks credentials, keys and tokens', () => {
  assert.equal(scrubText('postgres://user:pw@host/db'), 'postgres://[redacted]@host/db');
  assert.equal(scrubText('Authorization: Bearer abc.def-ghi'), 'Authorization: Bearer [redacted]');
  assert.equal(scrubText(`jwt ${JWT} end`), 'jwt [redacted] end');
  assert.equal(scrubText(`hash ${HASH}`), 'hash [redacted]');
  assert.equal(scrubText('key sb_secret_abcdefghijklmnop'), 'key [redacted]');
  assert.equal(scrubText('secret=hunter2 and password=x'), 'secret=[redacted] and password=[redacted]');
});

test('masks emails, phone numbers, card numbers and pound amounts', () => {
  assert.equal(scrubText('for host@example.test'), 'for [email]');
  assert.equal(scrubText('call 07700 900123 or +44 7700 900123'), 'call [phone] or [phone]');
  assert.equal(scrubText('card 4111 1111 1111 1111'), 'card [number]');
  assert.equal(scrubText('awarded £110.50 and £1,000'), 'awarded [amount] and [amount]');
});

test('takes the row out of a Postgres refusal', () => {
  assert.equal(
    scrubText('duplicate key value violates unique constraint "x". Key (email)=(a@b.test) already exists.'),
    'duplicate key value violates unique constraint "x". Key ([redacted]) already exists.',
  );
  assert.equal(scrubText('Failing row contains (1, Jo Smith, 07700 900123).'), 'Failing row contains ([redacted]).');
  assert.equal(scrubText('invalid input syntax for type uuid: "Jo Smith"'), 'invalid input syntax for type uuid: "[redacted]"');
  assert.equal(scrubText(`Unexpected token 'J', "Jo Smith's" is not valid JSON`), `Unexpected token 'J', "[redacted]" is not valid JSON`);
});

test('leaves ordinary words, short ids and error codes alone', () => {
  const text = 'call_next_number failed with code 23505 on ball 42 of 90';
  assert.equal(scrubText(text), text);
});

test('blocks player, team and contact key names in free-form data, at any depth', () => {
  const kept = scrubRecord({
    scope: 'host',
    player_name: 'Jo',
    teamName: 'The Quizzards',
    team: 'x',
    nested: { phone: '07700 900123', nickname: 'Jo', deeper: { token: 'x', claimant: 'Jo', ok: 'fine' } },
    list: [{ email: 'a@b.test' }],
    pairingCode: '123456',
  });
  assert.deepEqual(kept, {
    scope: 'host',
    player_name: '[redacted]',
    teamName: '[redacted]',
    team: '[redacted]',
    nested: { phone: '[redacted]', nickname: '[redacted]', deeper: { token: '[redacted]', claimant: '[redacted]', ok: 'fine' } },
    list: [{ email: '[redacted]' }],
    pairingCode: '[redacted]',
  });
});

test('stops at a depth rather than following a cycle for ever', () => {
  const loop: Record<string, unknown> = {};
  loop.again = loop;
  assert.doesNotThrow(() => scrubRecord(loop));
});

test('keeps only where a breadcrumb went, and drops console lines and taps', () => {
  const navigation: Breadcrumb = {
    category: 'navigation',
    data: { from: `/player/${SESSION}?x=1`, to: '/play', extra: 'drop me', url: '/api/time?token=abc' },
  };
  assert.deepEqual(scrubBreadcrumb(navigation)?.data, { from: '/player/[uuid]', to: '/play', url: '/api/time' });
  assert.equal(scrubBreadcrumb({ category: 'console', message: 'typed a secret' }), null);
  assert.equal(scrubBreadcrumb({ category: 'ui.click', message: 'button.pay' }), null);
});

function eventWithEverything(): ErrorEvent {
  return {
    type: undefined,
    message: `failed at /display/${SESSION}?rehearsal=1 for a@b.test`,
    logentry: { message: `host ${GAME}` },
    transaction: `/host/${SESSION}/${GAME}`,
    request: {
      method: 'POST',
      url: `https://bingo.example.test/auth/confirm?token_hash=${HASH}`,
      headers: { Cookie: 'sb-access-token=madeup', 'User-Agent': 'TestAgent/1', Authorization: `Bearer ${HASH}` },
      cookies: { a: 'b' },
      data: { claimant: 'Jo' },
      query_string: `token_hash=${HASH}`,
    },
    exception: {
      values: [
        {
          type: 'Error',
          value: `bad ${SESSION}`,
          stacktrace: {
            frames: [{ filename: `/player/${SESSION}?x=1`, abs_path: `https://x.test/invite#t=${INVITE_TOKEN}`, vars: { secret: 'x' } }],
          },
        },
      ],
    },
    breadcrumbs: [
      { category: 'fetch', data: { url: `/api/time?token=${HASH}`, method: 'GET' } },
      { category: 'console', message: 'secret' },
    ],
    extra: { arguments: ['[action:x]', { message: 'for a@b.test', playerName: 'Jo' }] },
    contexts: { nextjs: { request_path: `/auth/confirm?token_hash=${HASH}`, router_kind: 'App Router' } },
    tags: { route: `/player/${SESSION}` },
    user: { id: 7, email: 'a@b.test', ip_address: '203.0.113.1' },
  };
}

test('scrubs every part of an event, and changes nothing about the original', () => {
  const original = eventWithEverything();
  const before = JSON.stringify(original);
  const sent = scrubEvent(original);
  assert.equal(JSON.stringify(original), before);

  const all = JSON.stringify(sent);
  for (const secret of [SESSION, GAME, HASH, INVITE_TOKEN, 'a@b.test', 'madeup', '203.0.113.1', 'Jo', 'rehearsal']) {
    assert.equal(all.includes(secret), false, `${secret} must not be sent`);
  }
  assert.deepEqual(sent.request, { method: 'POST', url: 'https://bingo.example.test/auth/confirm', headers: { 'User-Agent': 'TestAgent/1' } });
  assert.equal(sent.transaction, '/host/[uuid]/[uuid]');
  assert.equal(sent.exception?.values?.[0]?.stacktrace?.frames?.[0]?.vars, undefined);
  assert.deepEqual(sent.breadcrumbs?.map((each) => each.category), ['fetch']);
  assert.deepEqual(sent.user, { id: '7' });
  assert.equal((sent.contexts?.nextjs as { request_path: string }).request_path, '/auth/confirm');
  assert.equal((sent.contexts?.nextjs as { router_kind: string }).router_kind, 'App Router');
});
