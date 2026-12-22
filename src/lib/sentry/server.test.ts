// The real Sentry package, started the way the server starts it, with what it would send caught by a
// transport that sends nowhere: no test here reaches the network.
import { after, afterEach, before, test } from 'node:test';
import assert from 'node:assert/strict';
import * as Sentry from '@sentry/nextjs';
import { captureRequestError, nameLoggedError, startServerReporting } from './server';

const DSN = 'https://abc123@127.0.0.1:9/1';
const caught: string[] = [];
let transportBroken = false;
const env = process.env as Record<string, string | undefined>;

const TOKEN = 'Zk3fixtureTokenThatIsFortyThreeCharacters-_';
const SESSION = '7ef7d8b8-6fe1-4d71-80c9-44a7c3e73ba1';
// Sentry sends a few lines of source beside each stack frame, which would include this file, so the
// fixtures are built here and the lines that use them name only the constants.
const EMAIL = ['a.host', 'example.test'].join('@');
const RECOVERY = ['/auth/confirm?token_hash', TOKEN].join('=');

// Built from parts, because Sentry sends lines of this file beside each stack frame.
const TAIL = ['(Use `node --trace-warnings ...`', 'to show where the warning was created)'].join(' ');
const NOTICE = `(node:8) ${['ExperimentalWarning', 'vm.USE_MAIN_CONTEXT_DEFAULT_LOADER'].join(': ')} is an experimental feature and might change at any time\n${TAIL}`;
const OTHER_NOTICE = `(node:8) ${['ExperimentalWarning', 'Fixture loading is experimental'].join(': ')}\n${TAIL}`;

const realConsoleError = console.error;

before(() => {
  env.NEXT_PUBLIC_SENTRY_DSN = DSN;
  env.NEXT_PUBLIC_SENTRY_ENVIRONMENT = 'test';
  env.NEXT_PUBLIC_SENTRY_RELEASE = 'made-up-commit';
  startServerReporting({
    transport: () => ({
      send: async (envelope) => {
        if (transportBroken) throw new Error('Sentry is unreachable');
        caught.push(JSON.stringify(envelope));
        return {};
      },
      flush: async () => true,
    }),
  });
  // The real console.error is kept for the test output; the integration wraps whatever is installed.
});

afterEach(() => {
  caught.length = 0;
});

after(async () => {
  console.error = realConsoleError;
  await Sentry.close(100);
});

const settle = async (): Promise<void> => {
  await Sentry.flush(500);
  await new Promise((resolve) => setTimeout(resolve, 50));
};

/** console.error with the output kept quiet. */
function logQuietly(...args: unknown[]): void {
  const write = console.error;
  // Sentry wraps console.error; call through it, but stop the line reaching stderr.
  const stderr = process.stderr.write.bind(process.stderr);
  process.stderr.write = (() => true) as typeof process.stderr.write;
  try {
    write(...args);
  } finally {
    process.stderr.write = stderr;
  }
}

test('does not watch requests, queries or timings, and does watch console errors', () => {
  const client = Sentry.getClient();
  for (const name of ['Http', 'NodeFetch', 'Console', 'Postgres', 'PostgresJs', 'LocalVariables']) {
    assert.equal(client?.getIntegrationByName(name), undefined, name);
  }
  assert.ok(client?.getIntegrationByName('LinkedErrors'));
  assert.ok(client?.getIntegrationByName('CaptureConsole'));
  const options = client?.getOptions();
  assert.equal(options?.tracesSampleRate, undefined);
  assert.equal(options?.sendClientReports, false);
  assert.deepEqual(
    { cookies: options?.dataCollection?.cookies, userInfo: options?.dataCollection?.userInfo, vars: options?.dataCollection?.stackFrameVariables },
    { cookies: false, userInfo: false, vars: false },
  );
});

test('a logged failure is named by its scope and its own words, scrubbed, and sent once', async () => {
  logQuietly('[action:callNextNumber]', { message: `connection terminated for ${EMAIL} on ${SESSION}`, code: '57P01' });
  await settle();
  const sent = caught.join('\n');
  assert.ok(sent.includes('[action:callNextNumber] connection terminated for [email] on [uuid] (57P01)'), sent.slice(0, 600));
  for (const secret of [EMAIL, SESSION]) assert.equal(sent.includes(secret), false, `${secret} must not be sent`);
  assert.equal(caught.filter((each) => each.includes('connection terminated')).length, 1);
});

test('two different faults in one scope are two reports, not one', async () => {
  logQuietly('[action:callNextNumber]', { message: 'first fault' });
  logQuietly('[action:callNextNumber]', { message: 'second fault' });
  await settle();
  const sent = caught.join('\n');
  assert.ok(sent.includes('first fault') && sent.includes('second fault'));
});

test('the same fault is sent once in five minutes', async () => {
  logQuietly('[admin:resetSession]', { code: '40001', message: 'could not serialize access' });
  logQuietly('[admin:resetSession]', { code: '40001', message: 'could not serialize access' });
  await settle();
  assert.equal(caught.filter((each) => each.includes('could not serialize access')).length, 1);
});

test('a host action saying no on purpose is not sent, and a real failure in the same scope is', async () => {
  for (const message of ['too_soon:350', 'refused: stage_already_won', 'heartbeat matched no row: control was taken over', 'not the controller']) {
    logQuietly('[action:callNextNumber]', { message });
  }
  await settle();
  assert.equal(caught.length, 0, caught.join('\n').slice(0, 400));

  logQuietly('[action:callNextNumber]', { message: 'deadlock detected' });
  await settle();
  assert.ok(caught.join('\n').includes('deadlock detected'));
});

test('the notice Node prints at start-up is not sent, and any other warning is', async () => {
  logQuietly(NOTICE);
  await settle();
  assert.equal(caught.length, 0, caught.join('\n').slice(0, 400));

  logQuietly(OTHER_NOTICE);
  await settle();
  assert.ok(caught.join('\n').includes('Fixture loading'));
});

test('a direct console.error with no scope shape is still sent, scrubbed', async () => {
  logQuietly(`state lookup failed for ${EMAIL}`, { token: TOKEN, detail: `x ${TOKEN}` });
  await settle();
  const sent = caught.join('\n');
  assert.ok(sent.includes('state lookup failed'));
  for (const secret of [TOKEN, EMAIL]) assert.equal(sent.includes(secret), false, `${secret} must not be sent`);
});

test('a thrown page error carries no secret in its address, and is not sent twice when Next also prints it', async () => {
  const error = new Error('page fault');
  captureRequestError(
    error,
    { path: `${RECOVERY}`, method: 'GET', headers: { cookie: TOKEN, 'next-url': RECOVERY } },
    { routerKind: 'App Router', routePath: '/auth/confirm', routeType: 'render' },
  );
  // Next prints the same Error object to the console after onRequestError.
  logQuietly(error);
  await settle();

  const sent = caught.join('\n');
  assert.ok(sent.includes('page fault'));
  assert.ok(sent.includes('/auth/confirm'));
  assert.equal(sent.includes(TOKEN), false);
  assert.equal(caught.filter((each) => each.includes('page fault')).length, 1, 'reported once');
});

test('nameLoggedError leaves an event that is not an app log line as it came', () => {
  const event = { type: undefined, message: 'plain', extra: { arguments: ['no scope here', { message: 'x' }] } };
  assert.equal(nameLoggedError(event), event);
  const bare = { type: undefined, message: 'plain' };
  assert.equal(nameLoggedError(bare), bare);
});

test('a Sentry that cannot send changes nothing for the code that logged the fault', async () => {
  transportBroken = true;
  try {
    assert.doesNotThrow(() => logQuietly('[action:x]', { message: 'while Sentry is unreachable' }));
    await settle();
    assert.equal(caught.length, 0);
  } finally {
    transportBroken = false;
  }
});
