// tests/sentry.test.ts
//
// App-level proofs for error tracking (Sentry), beside the unit tests in src/lib/sentry:
//   * /api/monitoring answers without sign-in because the auth proxy never sees it;
//   * the browser SDK stays lazy: nothing but src/lib/sentry/browser-client.ts and server.ts imports it;
//   * no source maps, tunnel route, tracing or replay, and no Sentry address in a public repository;
//   * every error boundary reports through the one hook, and the hook reports through the lazy reporter;
//   * every refusal the host actions can raise is decided: not sent, or sent on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isConnectionFault, isRefusalMessage, REFUSAL_KEYS } from '../src/lib/sentry/expected';

const ROOT = join(import.meta.dirname, '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(ROOT, path)).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

test('the auth proxy does not cover /api/monitoring, so a failed page can still report', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example-project.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'anon-key-for-tests-only-0000';
  const { config } = await import('../src/proxy');
  for (const entry of config.matcher) {
    assert.ok(!entry.startsWith('/api'), `${entry} would put an API route behind the proxy`);
  }
  // And the route itself asks for no sign-in: it reads no session, cookie or user.
  const route = read('src/app/api/monitoring/route.ts');
  assert.doesNotMatch(route, /supabase|getUser|requireRole|cookies\(/i);
});

test('only the lazy browser client and the server start import the Sentry package', () => {
  const importers = sourceFiles('src')
    .filter((path) => /from ['"]@sentry\/nextjs['"]/.test(read(path)))
    .map((path) => relative('src', path))
    .sort();
  assert.deepEqual(importers, [
    'app/api/monitoring/route.ts',
    'lib/sentry/browser-client.ts',
    'lib/sentry/browser-options.ts',
    'lib/sentry/options.ts',
    'lib/sentry/scrub.ts',
    'lib/sentry/server.ts',
    'lib/sentry/throttle.ts',
  ].sort());
  // These take types only; check they take nothing else.
  for (const path of ['src/lib/sentry/options.ts', 'src/lib/sentry/scrub.ts', 'src/lib/sentry/throttle.ts', 'src/lib/sentry/browser-options.ts']) {
    assert.match(read(path), /import type (?:\{[^}]*\}|\* as \w+) from '@sentry\/nextjs'/, `${path} imports types only`);
    assert.doesNotMatch(read(path), /^import (?!type)[^\n]*'@sentry\/nextjs'/m, `${path} imports no code`);
  }
});

test('the page-load path imports only the small reporter, never the client', () => {
  const browser = read('src/lib/sentry/browser.ts');
  assert.doesNotMatch(browser, /^import [^\n]*browser-client/m, 'browser-client is fetched with import(), not imported');
  assert.match(browser, /import\('\.\/browser-client'\)/);
  assert.match(read('src/instrumentation-client.ts'), /startBrowserReporting\(\)/);
});

test('no source maps upload, tunnel route, tracing or replay', () => {
  const config = read('next.config.ts');
  assert.doesNotMatch(config, /withSentryConfig|tunnelRoute|sourcemaps|widenClientFileUpload/i);
  for (const path of [...sourceFiles('src/lib/sentry'), 'next.config.ts']) {
    assert.doesNotMatch(read(path), /tracesSampleRate|replaysSessionSampleRate|replayIntegration|browserTracingIntegration|sendDefaultPii\s*:\s*true/, path);
  }
  assert.match(read('src/lib/sentry/options.ts'), /sendClientReports: false/);
});

test('no Sentry address, project id or token in a public repository', () => {
  const files = [...sourceFiles('src'), '.env.example', 'docs/claude/environment-variables.md', 'next.config.ts'];
  for (const path of files) {
    const text = read(path);
    assert.doesNotMatch(text, /ingest\.[a-z.]*sentry\.io|sentry\.io\/\d|@o\d{4,}\./i, `${path} names a Sentry project`);
    assert.doesNotMatch(text, /sntrys_|sntryu_/, `${path} holds a Sentry auth token`);
  }
});

test('every error boundary recovers through the one hook, and the hook reports through the lazy reporter', () => {
  for (const path of ['src/app/global-error.tsx', 'src/app/display/error.tsx', 'src/app/player/error.tsx']) {
    assert.match(read(path), /useErrorRecovery\(/, `${path} uses the hook`);
  }
  const hook = read('src/hooks/use-error-recovery.ts');
  assert.match(hook, /from '@\/lib\/sentry\/browser'/);
  assert.match(hook, /reportBrowserError\(error, false\)/);
  // The report is made once per error, beside the log line, not on every render or retry.
  const logAt = hook.indexOf('logError(scope, error)');
  const reportAt = hook.indexOf('reportBrowserError(error, false)');
  assert.ok(logAt > 0 && reportAt > logAt && reportAt - logAt < 300, 'reported beside the log line');
});

test('the poll, heartbeat and realtime code never touches the reporter', () => {
  for (const path of [
    'src/lib/poll-runner.ts',
    'src/lib/realtime-connector.ts',
    'src/lib/retrying-read.ts',
    'src/lib/heartbeat.ts',
    'src/hooks/use-realtime-channel.ts',
    'src/hooks/use-build-check.ts',
  ]) {
    assert.doesNotMatch(read(path), /sentry/i, `${path} must behave the same with reporting on, off or unreachable`);
  }
});

test('every refusal key the host actions can raise is decided: not sent, or sent on purpose', () => {
  const source = read('src/app/host/actions.ts');
  const map = source.slice(source.indexOf('const HOST_RPC_ERRORS'), source.indexOf('function mapHostRpcError'));
  assert.ok(map.length > 500, 'found the map');

  // Each entry is `key: { error: ...` or `key: {` followed by `error: ...` on the next lines.
  const entries = [...map.matchAll(/^ {2}([a-z_]+): \{\s*(?:\n\s*)?error: ([^\n]*)/gm)].map((m) => ({ key: m[1]!, error: m[2]! }));
  assert.ok(entries.length > 30, `read the entries, got ${entries.length}`);

  // Reported on purpose: they map to the generic message (a client bug), are named as a client bug in the
  // map's own comments, or mean "could not read this game" (a real read fault).
  const REPORTED_ON_PURPOSE = new Set([
    'invalid_sequence',
    'attempt_required',
    'claim_fields_protected',
    'request_id_reused',
    'wrong_session',
    'game_not_found',
    'game_state_not_found',
    'session_not_found',
  ]);

  for (const { key, error } of entries) {
    if (REPORTED_ON_PURPOSE.has(key)) {
      assert.equal(REFUSAL_KEYS.has(key), false, `${key} is reported on purpose, so it must not be in REFUSAL_KEYS`);
    } else {
      assert.equal(REFUSAL_KEYS.has(key), true, `${key} (${error.slice(0, 40)}) is a new refusal: add it to REFUSAL_KEYS (not sent) or to REPORTED_ON_PURPOSE above`);
    }
  }
  const known = new Set(entries.map((entry) => entry.key));
  for (const key of REFUSAL_KEYS) assert.ok(known.has(key), `${key} is in REFUSAL_KEYS but no longer raised`);
});

test('the host-facing wording of every refusal is also not sent, because relayed refusals are logged as words', () => {
  const source = read('src/app/host/actions.ts');
  const map = source.slice(source.indexOf('const HOST_RPC_ERRORS'), source.indexOf('function mapHostRpcError'));
  const entries = [...map.matchAll(/^ {2}([a-z_]+): \{\s*error: (['"])((?:\\.|(?!\2).)*)\2/gm)];
  const refusals = entries.filter((entry) => REFUSAL_KEYS.has(entry[1]!));
  assert.equal(refusals.length, REFUSAL_KEYS.size, 'every refusal key has a plain wording to check');
  for (const entry of refusals) {
    const wording = entry[3]!.replace(/\\'/g, "'");
    assert.equal(isRefusalMessage(wording), true, `${entry[1]}: "${wording}" must be a known refusal wording`);
  }
  // The wordings the actions raise themselves, by name.
  for (const constant of ['NOT_CONTROLLER_ERROR', 'STATE_MOVED_ERROR']) {
    const found = source.match(new RegExp(`const ${constant} = '([^']*)'`));
    assert.ok(found, constant);
    assert.equal(isRefusalMessage(found[1]!), true, constant);
  }
  assert.equal(isRefusalMessage('expected stage 2, found 3'), true);
  // The messages that mean a real fault stay reported.
  for (const constant of ['GENERIC_ACTION_ERROR', 'COULD_NOT_READ_GAME_ERROR']) {
    const found = source.match(new RegExp(`const ${constant} = '([^']*)'`));
    assert.ok(found, constant);
    assert.equal(isRefusalMessage(found[1]!), false, constant);
  }
});

test('a chunk that would not load on a weak signal is a dropped connection, not a fault', () => {
  for (const words of [
    'ChunkLoadError: Loading chunk 183 failed.',
    'Failed to load chunk /_next/static/chunks/abc.js',
    'error loading dynamically imported module: https://x.test/_next/static/chunks/a.js',
    'Importing a module script failed.',
  ]) {
    assert.equal(isConnectionFault(new Error(words)), true, words);
  }
});
