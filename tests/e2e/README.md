# Browser tests for the host's live game

Playwright tests for the opened iPhone Duo split view and the folded screen. **Local only**: not in CI, and
`npm test` never runs them (Node's runner picks up `*.test.ts`; these are `*.spec.ts`).

## Run them

Needs Docker, the Supabase CLI and a few minutes. The tests use their own throwaway database
(project `cashbingo-e2e`, ports 62320 to 62327, config in `stack/`), never a real project, and refuse any other address.

```bash
npm ci
npx playwright install webkit chromium   # once
bash tests/e2e/stack/stack.sh start       # once; leaves out the services the app does not use
npm run test:e2e                          # builds the app against that database, serves it on port 3162, runs everything
bash tests/e2e/stack/stack.sh stop
```

- `E2E_PORT` changes the port (default 3162). Pick one nothing else uses.
- `E2E_REUSE_SERVER=1` reuses a server already on that port (quick re-runs: it can be a stale build).
- `E2E_BASE_URL=http://localhost:<port>` runs against a server that is already running and starts none.
- One worker, no retries, long timeouts: the tests share the same pretend games, and a busy Mac is waited for, not retried.
- Each run makes `admin@bingo.test` (admin) and `host@bingo.test` (host, for the takeover test) with one password made fresh
  each run, so nothing is stored, and signs in as the admin.
- Every page is given a stand-in `navigator.wakeLock` that always says yes: headless Chromium refuses the real one, which
  would put the "may go to sleep" line on every screen. `recovery.spec.ts` swaps in one that refuses, for its own tests.

## What is here

| File | Covers |
|---|---|
| `calling.spec.ts`, `claims.spec.ts`, `break.spec.ts` | At each of the seven opened sizes: the fold is exactly 475.5px, nothing scrolls, the board clears the home bar, every button is whole and 44px high, and the board squares are the size the spec says. Every calling and claim state, and a break taken both ways |
| `fold.spec.ts` | A claim carried across every fold; reload mid-claim; a tie; undo and check again; "Starting the check"; dialogs clear of the fold |
| `folded.spec.ts` | 65 folded pictures against `baseline/folded/`, taken from a build of `2b4bde9` (before the split view), sign out icon hidden |
| `jackpot.spec.ts` | Confirm winner stays off until the jackpot question can be asked (the snowball fault fixed in PR 42) |
| `render.spec.ts` | `scripts/check-render.js` at 951x585, 867x587 and 669x867 |
| `large.spec.ts`, `large.chromium.spec.ts` | Tablets (WebKit) and laptops (Chromium): nothing overlaps or runs off |
| `recovery.spec.ts` | Slice 5, folded and opened: a claim finished on a second device closes on this one and says so (three ways), never on the device that finished it; a takeover mid-claim; signed out says so with a Sign in link that comes back to the game; a cut network keeps the connection message; winners that will not load say so, then recover; a phone that may sleep is told; the fold stays at 475.5 with every line on screen |

`support/` holds the shared parts: the stack, the pretend night and the game set-up (`db.ts`), sign-in (`auth.ts`), the measuring (`host.ts`),
and the page fixtures (`fixtures.ts`, including `secondPage`, a second device signed in as the same person).

## The folded baselines

`baseline/folded/*.png` must come from `2b4bde9`, never from the code under test. `folded.spec.ts` refuses
`--update-snapshots` unless the server's `/api/build` says `2b4bde94647061f6e633990246e8fab5ab453961`. To retake them:
check out `2b4bde9` in a clean folder, `npm ci`, build it (the first build exits 1 with a Next.js security notice; run it again) with
`VERCEL_GIT_COMMIT_SHA=2b4bde94647061f6e633990246e8fab5ab453961` and the same environment `playwright.config.ts` sets, serve it with
`next start`, then run `E2E_BASE_URL=http://localhost:<port> npx playwright test folded --update-snapshots`.
