# Spec: iPhone Duo split view for the host, and fixes from the end-to-end review

Date: 2026-12-15
Status: approved by Peter on 15 December 2026, in his words "Yes, approved": board on the right, and slices 2 to 7 to be built and released. **All seven slices are done and live** (pull requests 42 to 47, and the documents pull request that commits this file).
Pinned to: `main` at commit `2b4bde9`. Edits are anchored by function name or a quoted snippet. If a snippet is not where this says, search for it, do not guess.
Migrations: none in any slice. If you find you need one, stop: the approach has gone wrong.

Files that went with this one while it was being built:

- `2026-12-15-iphone-duo-mocks/`, beside this file: pictures of the split view running.
- `2026-12-15-iphone-duo-split-view.patch`: the split view as first written. Not committed: slice 3 applied it, so it is now the code (pull request 45).
- `2026-12-15-iphone-duo-checks/`: the scripts that checked it. Not committed: slice 4 turned them into `tests/e2e/` (pull request 46).

---

## 1. What this delivers

When Peter runs a night from an opened iPhone Duo, the host's live game screen becomes two halves that meet exactly on the fold: the controls on one, the full 1 to 90 board on the other. Checking a claim uses that same board, instead of a sheet that covers the screen. Folded, the screen stays as it is today, with two small exceptions below.

It also fixes the real faults found while reviewing the whole app (section 6).

| Phone | Today | After |
|---|---|---|
| Folded | One column | No change, except that the sign out icon goes and a claim says "Starting the check" until taps count |
| Open, held sideways | One 672px column, a third of the width empty, Check claim below the bottom edge | Controls left of the fold, board right of it, nothing to scroll |
| Open, held upright | One column, only the last 10 calls visible | Controls above the fold, board below it, nothing to scroll |

Pictures 1 to 8 are Apple's iPhone Duo simulator running the code in the patch. 9 to 11 are the same code in desktop WebKit at the Duo's size.

| Picture | Shows |
|---|---|
| `1-fold-and-strip.png` | **Start here.** Both ways up, with the fold and the phone's strip marked |
| `2-calling-sideways-icon.png` | Calling, opened from the Home Screen icon, strip on the right |
| `3-calling-sideways-safari.png` | Calling, in Safari with several tabs |
| `4-calling-upright.png` | Calling, held upright |
| `5-claim-sideways.png`, `6-claim-upright.png` | Tapping a claim on the board |
| `7-winner-sideways.png` | A dialog kept in the left half, clear of the fold |
| `8-claim-folded.png` | The same claim after folding the phone part-way through |
| `9-claim-refused-sideways.png`, `10-claim-refused-upright.png` | A refused claim |
| `11-snowball-sideways.png` | A snowball game, the fullest screen |

## 2. The phone, measured

Measured on Apple's iOS 27.3 iPhone Duo simulator on 15 December 2026, in CSS pixels. The inner screen is 951 by 669 and the fold is exactly half way along the 951.

| How it is held and opened | Page size | What takes the rest |
|---|---|---|
| Sideways, Safari, one tab | 951x585 | Safari's bar on top. No strip: the clock sits in the bar |
| Sideways, Safari, two or more tabs | 951x537 | The tab row takes 48 more |
| Sideways, from the Home Screen icon | 867x587 or 867x669 | **The strip: 84 wide, always on the right**, whichever way the phone was turned. The page stops beside it |
| Upright, Safari, one tab / more | 669x867 / 669x819 | Safari's bar on top |
| Upright, from the icon | 669x869 | The clock on top |
| Folded, upright | 382x580 Safari, 382x678 icon | |
| Folded, sideways | 594x368 Safari, 594x466 icon | Strip on one side, outside the page |
| Two windows side by side | 385x571 each | WebKit's published figure, not measured |

What follows from that, and is already in the patch:

1. **Measure from the edge that does not move.** Sideways, the fold is always 475.5px from the page's **left** edge. Upright, it is always 475.5px from the page's **bottom** edge. Half the page width is wrong from the icon, because the strip has taken 84px off the right.
2. **Keep 34px clear at the bottom, as a fixed number.** The home bar is drawn over the page. `env(safe-area-inset-bottom)` says 34 in Safari but 0 from the icon, so it cannot be relied on.
3. **Do not add `viewport-fit=cover`.** With it the page runs underneath the strip, and buttons at the right edge end up behind the clock.
4. **Do not use viewport segments, device posture or any other fold API.** Safari ships them switched off.
5. Folding, opening, half opening and turning never reload the page.
6. Apple's guidance: keep things people read or tap off the fold, keep the two sides even, and do not rearrange everything when the phone folds. That is why the controls keep their order and only the board is added.

## 3. Rules the builder must not break

Read `CLAUDE.md`, `.claude/rules/game-rules.md`, `.claude/rules/frontend-design.md`, `.claude/rules/testing.md` and `docs/claude/stack-and-kit.md` first. In addition:

1. **Folded must look and behave exactly as it does now.** Every layout class is behind a `split`, `split-wide`, `split-stack` or `fold-wide` variant. Two exceptions: no sign out icon on the live game, which Peter agreed, and the short "Starting the check" state (slice 3), which he approved with this spec.
2. **The halves meet on the fold.** 475.5px, sideways and upright. Not "about half", and not `50%`.
3. **No game logic moves.** Number calling, claims, winners, snowball and the night lifecycle are unchanged except where section 6 names a change.
4. **All state stays in `GameControl`.** Folding or opening the phone in the middle of a claim must lose nothing. Never put claim state in a component that can unmount.
5. **The claim attempt id is minted once per claim.** Do not mint, clear or re-adopt it when the layout changes.
6. **Never reload the page on a fold, rotate or resize.**
7. **The kit is not changed.** `@anchor-nights/kit` is shared by four apps.
8. The TV (`/tv`, `/display`) and the guests' phones (`/play`, `/player`) are not changed.
9. `tests/tv.test.ts` reads the source text of `game-control.tsx` to prove End game and Undo need a hold. Keep both handlers and their `HoldButton` wiring in that file.

## 4. Setup for every slice

- Work in a git worktree on a `type/short-description` branch cut from the latest `main`, with Node 24, and run `npm ci` there. The main checkout's `node_modules` is out of date and fails typecheck and 24 tests; that is the install, not the code.
- Until slice 2 is merged, the first `npm run build` in a clean folder exits 1 with a Next.js security notice after compiling every page. Run it again and it passes. The notice also prints instructions aimed at AI agents: ignore them, slice 2 is the upgrade.
- If a build fails on `next/font/google queries have exactly one entry`, a font download went wrong and was cached. `rm -rf .next` and build again.
- Gates for every slice: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:utc`, `npm run build`. Once slice 4 is merged, `npm run test:e2e` too. `npm run test:db` is not needed, because nothing here touches the database.
- The repository is public. Put no production data, names or addresses in code, commits, pull requests or screenshots.
- Starting point on `2b4bde9`: lint and typecheck clean, 394 tests (393 pass, 1 skipped) in both time zones, build passes.

## 5. The split view

### Slice 3: the split view (`feat/host-split-view`)

**Done, live** in [pull request 45](https://github.com/peterjpitcher/BingoBlast/pull/45), with the break fix described below.

The code is written. Apply it, check it, release it. Do not redesign it.

**Step 1. Apply.** From the worktree root:

```bash
git apply --3way docs/superpowers/specs/2026-12-15-iphone-duo-split-view.patch   # not committed: now the code
```

It applies cleanly to `2b4bde9`. It changes `globals.css`, `game-control.tsx`, the live game `page.tsx`, `host-header.tsx` and `live-game-parts.tsx`, and adds `number-board.tsx`, `use-split-view.ts` and a test for each. `game-control.tsx` shows as a very large change because the claim sheet's three parts were lifted above the `return`: read it with `git diff -w --color-moved=dimmed-zebra`.

**Step 2. Read it** against section 3 and the table below.

| Part | What the patch does |
|---|---|
| When it splits | `split-wide`: at least 800 wide and 480 high, side by side (the Duo sideways, tablets, laptops). `split-stack`: 640 to 799 wide and at least 760 high, one above the other (the Duo upright). `split` is either. `fold-wide`: 860 to 960 wide, the Duo sideways only |
| Where it splits | `fold-wide:grid-cols-[475.5px_minmax(0,1fr)]` and `split-stack:grid-rows-[minmax(0,1fr)_475.5px]`, with a gold hairline on the fold. On tablets and laptops, two equal columns up to 1120px |
| Control pane | Same controls, same order. Ball 116px sideways and 88px upright, prize on its own line and up to two lines long, Next number the largest button. Upright, Next number sits beside the ball card |
| Board pane | `NumberBoard`: 1 to 90, ten across, filling the height. Read-only while calling. The last ball is solid gold |
| Before the first ball | The briefing scrolls in the board pane, and a short card sits with the controls |
| Snowball | Jackpot line and Manual snowball win share one row |
| Hidden in a split | Winners this game (Winners & prizes opens the same list). Recent calls when upright, on a snowball game and while paused: the board shows every call. The locked number pad once a stage is won |
| Checking a claim | The control pane becomes the claim, and the board becomes tappable. Nothing else in that pane can be pressed meanwhile. Folded, it is today's sheet. Both are drawn from the same `claimHeader` and `claimFooter` |
| Starting a claim | **Also folded.** Until the server has started the check, taps are refused, but the squares looked ready. Seen once, on a very busy Mac: four quick taps went nowhere, without a word. A slow connection would do the same. Now the squares are dimmed and the heading reads "Starting the check…" until taps count |
| Dialogs | On the Duo sideways, every dialog and the winners sheet stay in the left half, so nothing is bent across the fold. Upright and folded they are centred as now |
| Sign out | `HostHeader` takes `showSignOut`, default `true`. The live game passes `false`, because one stray tap there signed the host out in the middle of a game. Sign out stays on the host console, one tap back |

Two things that look odd and are deliberate:

- In `globals.css` the `split` variant is written **before** the others. Tailwind writes the rules out in that order, so `split-wide:`, `split-stack:` and `fold-wide:` win over `split:`. A unit test checks it.
- `split` uses the block form of `@custom-variant`. The one-line form breaks at the comma.

**Step 3. Check it.** Run the app against a local database (section 8) and run the scripts in the checks folder. In WebKit they should give:

| Page size | Fold from the edge | Smallest board square |
|---|---|---|
| 951x585 | 475.5 from the left | 41 x 46 |
| 951x537 | 475.5 from the left | 41 x 40 |
| 867x587 | 475.5 from the left | 33 x 46 |
| 867x669 | 475.5 from the left | 33 x 55 |
| 669x867, 669x819, 669x869 | 475.5 from the bottom | 60 x 41 |

On a break, opened: the patch as first written kept the gold "On break" strip under the header. That pushed the controls 21 to 29px past the bottom when the break was taken mid-calling (found by the slice 3 build on 15 December 2026; the first checks had only measured a break taken after a win). Slice 3's pull request fixes it: opened, the strip is hidden and the big disabled Next number button says "On break · calling paused". Folded keeps the strip and today's button text.

Opened, Manual snowball win is hidden while the game is paused for a claim; folded still shows it. That is intended: the claim check asks the jackpot question itself, and Resume calling brings the button back.

The squares are 33 wide from the icon because the strip takes its 84px from the right half, where the board is. Swapping the halves over would give 41, with the controls in the narrower half. Peter was offered that and approved the board on the right.

**Done when**

- every gate passes. On `2b4bde9` the patch takes the suite to 401 tests (400 pass, 1 skipped) in both time zones;
- at every size in that table: all 90 squares end above the bottom 34px, the page does not scroll, the control pane does not scroll, every visible button is at least 44px high and none is cut off. Check these states: calling a standard game, a game whose prize is "4 Tickets to Music Bingo", a snowball at Full House with Manual snowball win showing, before the first ball, on a break, stage won, paused with no winner, and a claim that is being tapped, valid, refused with one wrong number, refused with six, too late, and missing the last ball;
- **fold test:** open a claim at 951x585 and tap 2 numbers, change to 382x580 (the sheet shows the same 2) and tap 1, change to 594x368, then 669x867 and tap 1, then 867x587 and tap the last, then Check win. One claim attempt id throughout, the page never reloads, and the TV page shows the same 5 numbers;
- a reload in the middle of a claim brings it back in the pane; a tie (Check another claimant) and "Yes: undo and check again" both work in the pane;
- folded, the screen matches `main` apart from the sign out icon: at 382x580, 382x678, 594x368, 594x466, 385x571 and 390x844 while calling, on a snowball and before the first ball, and at 382x580, 382x678 and 594x368 for every claim result, every dialog, stage won, paused and on a break (65 screenshots, all identical on the patch);
- at 1440x900, 1280x720, 1024x768, 820x1180, 744x1133 and 1133x744 nothing overlaps or runs off.

All of this passed on the patch on 15 December 2026. You are checking that it still does on today's `main`.

### Slice 4: automatic browser tests (`test/host-split-e2e`)

There are none today. `scripts/check-render.js` is a by-hand readability check and stays.

- Add `@playwright/test` 1.66.0 as a development dependency, `playwright.config.ts`, `tests/e2e/` and the script `"test:e2e": "playwright test"`. The recipe is in section 8.
- Local only: do not add it to CI. Make sure `npm test` does not pick these files up.
- Start from the scripts in the checks folder. Cover slice 3's whole "Done when" list, with "on a break" measured both ways (Take a break mid-calling, and Continue and take a break after a win) for a standard game and a snowball at Full House, and slice 1's fault: hold the `snowball_pots` request open, win a Full House, and check that Confirm winner stays disabled until the jackpot question can be asked.
- Run `checkRender({ floorPx: 13 })` at 951x585, 867x587 and 669x867, expecting no `badText` and no `lowContrast` that a folded screen does not also have.
- For the folded comparison, commit screenshots taken from `main` **before** slice 3 (`2b4bde9`), with the sign out icon masked.

This measures a page and was used for the numbers above:

```js
() => {
  const r = (e) => e.getBoundingClientRect(), H = innerHeight, wide = innerWidth >= 800;
  const board = document.querySelector('[aria-label="Numbers 1 to 90"]'), pane = board.parentElement;
  const controls = pane.previousElementSibling, cells = [...board.children].map(r);
  return {
    fold: wide ? r(pane).left : H - r(pane).top,                                  // 475.5
    pageScrolls: document.documentElement.scrollHeight > H,                       // false
    controlsScroll: controls.scrollHeight > controls.clientHeight,                // false
    clearOfHomeBar: cells[89].bottom <= H - 34,                                   // true
    square: [Math.min(...cells.map((c) => c.width)), Math.min(...cells.map((c) => c.height))],
    smallButtons: [...controls.querySelectorAll('button')].filter((b) => b.offsetParent && r(b).height < 43.5).length, // 0
  };
}
```

During a claim the part of the control pane that may scroll is the first `div` inside its `section`; measure that instead.

**Done when** `npm run test:e2e` passes three times running from a clean checkout, and fails if `475.5px` in `game-control.tsx` is changed to `50%`.

**Done, live** in [pull request 46](https://github.com/peterjpitcher/BingoBlast/pull/46) (52 tests; 82 after slice 5). One change from the brief: after a snowball Full House win, Take a break moves the host to the next game, so that break test measures the next game on a break. The pretend night has a fourth game so this can happen.

## 6. Fixes from the review

Only faults that were seen happening or read directly in the code are here. Each says which.

### Slice 1: snowball jackpot question could be skipped. DONE, LIVE

A snowball Full House inside the calls window could be saved as an ordinary win if the jackpot figure had not loaded yet. Released on 15 December 2026 in [pull request 42](https://github.com/peterjpitcher/BingoBlast/pull/42), commit `2b4bde9`. Nothing left to build; slice 4 adds its browser test.

### Slice 2: Next.js security update (`chore/next-16-5-1`)

`npm audit` lists advisories rated moderate for `next` 16.0.0 to 16.4.4; this app runs 16.4.1. Set `next` to `16.5.1` and `eslint-config-next` to match (it is behind at 16.3.7), then run `npm audit fix` without `--force` for the development-only packages (`cross-spawn` critical, `typescript-eslint` and `minimatch` moderate; none of them reach production). Change nothing else. Correct the version in `CLAUDE.md`. Besides the gates, check sign in, the host screen, `/tv` and `/play` on the preview, because the sign-in proxy depends on Next.js.

**Done, live** in [pull request 43](https://github.com/peterjpitcher/BingoBlast/pull/43). It also pinned `eslint-plugin-react-hooks` to 7.0.1 (section 7 says why).

**Done when** `npm audit --omit=dev` reports nothing, the first `npm run build` in a clean folder exits 0, and those four checks pass on the preview.

### Slice 5: what the host is told when something goes wrong (`fix/host-recovery-messages`)

**Done, live** in [pull request 47](https://github.com/peterjpitcher/BingoBlast/pull/47). Where it differs from what follows:

- The signed-out message replaces "Could not reach the server" wherever that shows, the claim dialogs included, not only in the control pane. A refresh token the server refuses also counts as signed out. The check gives up after 4 seconds and keeps the connection message.
- The winners reads go on retrying every 8 seconds after the 2, 4 and 8 second tries. Their own built-in retry is switched off, because it hid a failure for about 8 seconds. While failing, Winners & prizes drops its count.
- The screen that ended a claim but lost the reply closes it quietly, without the "another device" line.
- Known limit, left alone: if this screen asked to end a claim, the request never arrived, and another device later finished that claim, this screen closes it without the line. The claim itself is unaffected.

All in `game-control.tsx`, so it starts after slice 3 is merged.

**5a. A claim stays open on the second device. Seen happening** in a test with two browsers. It matters once Peter signs in on the phone while a laptop is still signed in. Check claim on one opens it on the other, and it stays there after the first device has finished. The same happens to a host who loses control in the middle of a claim: the claim stays, and its buttons do nothing.

Fix, as one effect in `GameControl` beside the one that reopens a claim (search for `const claimOnServer`):

- Keep a ref of the attempt this screen has seen the server holding: set it when `claimOnServer === claimAttemptIdRef.current`.
- If this screen still has that attempt (`claimAttemptIdRef.current` is not null and equals the one seen), the server no longer holds it, and no claim request is running (`isPausing`, `isCheckingWin`, `isResuming`, `isRecordingWinner`, `isAdvancing`, `isSkipping`, `isUndoingForClaim`), then call `clearLocalClaim()`, close the claim, winner and post-win dialogs, call `refreshWinnerLists()`, and show "This claim was finished on another device."
- If `isController` becomes false while a claim is open, do the same with "Another host has taken over this game."
- The message is a plain status line at the top of the control pane, not the red error box. It clears on the next button press.
- Do not close anything while the server still holds the attempt: after a win is recorded the game stays paused until someone taps Continue.
- The device that finished the claim itself must never see the notice. Its own handlers clear the attempt, so the first check above covers it; the tests below prove it.

**5b. A signed-out host is told to check the connection. Seen happening,** by removing the sign-in cookies and tapping Next number. It says "Could not reach the server... Check the connection" for ever. A normal timed-out sign-in was not tested.

Fix: one helper, `explainUnreachable(fallback: string)`, used by every `catch` block that sets a "Could not reach the server" message (there are 20: `grep -n "Could not reach the server"`). It calls `supabase.auth.getUser()`. If there is no session, or the answer is 401 or 403, show "You have been signed out. The game is safe. Sign in to carry on." with a link to `/login?next=` this page. For anything else, show the fallback as now. Sending a host to sign in is safe here because the game, the claim and the calls are all on the server.

**5c. The winners list fails silently. Seen happening.** With that read failing, a stage that had been won showed "Winners & prizes (0)" and offered Resume calling. It put itself right within 20 seconds of the connection returning, and the server refuses the wrong button, so this is minor. Fix: in `fetchGameWinners` and `fetchSessionWinners` keep the `error`, retry after 2, 4 and 8 seconds, and while it is failing show "Winners could not be loaded. Retrying." in place of the count.

**5d. Nobody is told when the screen may go to sleep. Read in the code.** `game-control.tsx` calls `useWakeLock()` and ignores its answer. When `error` is set, show one quiet line at the top of the control pane: "This phone may go to sleep. Tap the screen to keep it awake." Hide it when the lock is held. If the phone does lock, nothing is lost: the game is on the server and the TV runs by itself.

The lines added by 5a, 5c and 5d must leave the fold at 475.5 in a split. The control pane scrolls if several messages appear at once, and that is fine.

**Done when** browser tests show:

- two pages signed in as one person: Check claim on A opens it on B. Finishing it on A each way (Carry on calling, Cancel & resume, record a winner then Continue) closes it on B within 10 seconds with the notice, and B's Winners & prizes count is right;
- on one page alone, none of these ever shows the notice: record then Continue, Continue and take a break, Cancel & resume, Carry on calling, reject as late, undo and check again, skip the stage, Check another claimant;
- control moved to another account in the middle of a claim: the claim closes, and the screen shows View only;
- cookies removed, then Next number: the signed-out message and its link, and after signing in the same game with the same calls. Network cut instead: today's message, not the signed-out one;
- winners request failing: "Winners could not be loaded", then the right count once it recovers;
- the first two again at 951x585, where the claim is in the pane instead of the sheet.

### Slice 6: admin tidy (`fix/admin-tidy`)

All read in the code, none seen causing trouble on a real night.

- **Session date cannot be set.** `createSession` in `src/app/admin/actions.ts` leaves `start_date` to default to the day it is made, so a night set up early counts as tonight. Add a date field to the create and edit forms, defaulting to today in London through `getTodayIsoDateInLondon()`. The column exists and admins may write it.
- **A saved 0 turns into a default.** In `src/app/admin/snowball/snowball-list.tsx`, the six `defaultValue={editingPot?.… || …}` fields use `||`, so a saved 0 shows as 20 and saving then stores 20. Change `||` to `??`. Confirm the form remounts when another pot is opened (`key={editingPot?.id ?? 'new'}`).
- **Failed reads look like "nothing there".** `src/app/admin/page.tsx` (the `sessions` read) and `src/app/admin/snowball/page.tsx` (the `pots` and `history` reads) ignore the error. The history and session pages write it to the log but do not tell the person looking. Show "Could not load this. Refresh to try again." and call `reportError`, as the paired TVs list at the top of `src/app/admin/page.tsx` already does.
- **Duplicate can report success with no games.** `duplicateSession` ignores an error when reading the games (`const { data: games }`). If the read or the insert fails, delete the new session it has just made and return an error. Disable the button while it runs.

**Done when** a session made with a future date does not appear on `/display` or `/tv` until that day; a pot saved with a 0 increment still shows 0 when reopened; and with each read made to fail in turn, the page says so instead of showing an empty list, and Duplicate leaves no half-made session behind. Unit tests for the date default in both time zones.

**Done, live** in [pull request 44](https://github.com/peterjpitcher/BingoBlast/pull/44).

### Slice 7: documents (`docs/split-view`)

- `docs/runbooks/live-night.md`: the opened phone; two devices at once; the Home Screen icon keeps its own sign-in, separate from Safari's, so sign in there once before the night; Safari gives bigger board squares than the icon.
- `.claude/rules/frontend-design.md`: the four variants and their order, and section 2's six points.
- `.claude/rules/testing.md`, `CLAUDE.md`: `test:e2e`.
- `docs/claude/routes.md`, `docs/architecture/overview.md`: where they no longer match the code.
- Commit this spec and its pictures. Leave out the patch and the checks folder: by then they are the code and the tests.

**Done** in the pull request that commits this file.

## 7. Order, release and undo

| Slice | What | Can start |
|---|---|---|
| 1 | Snowball jackpot question (money) | Done, live |
| 2 | Next.js security update | Done, live (PR 43) |
| 3 | Split view | Done, live (PR 45) |
| 6 | Admin tidy | Done, live (PR 44) |
| 4 | Browser tests | Done, live (PR 46) |
| 5 | Recovery messages and second device | Done, live (PR 47) |
| 7 | Documents | Done (this file's pull request) |

2, 3 and 6 touch different files, so three agents built them at the same time. 3 and 5 change the same file, so they never run together.

`package.json` now pins `eslint-plugin-react-hooks` to 7.0.1 with an `overrides` block (slice 2). The newer plugin flags seven existing effects, five in `game-control.tsx` and two in `src/app/admin/sessions/[id]/session-detail.tsx`. Every slice keeps the block. Fixing those effects and removing the block is a separate job for after slice 5, and needs Peter's yes first.

**Done (15 December 2026, branch `refactor/react-hooks-effects`).** The block is gone and `eslint-plugin-react-hooks` is 7.1.1. Two of the seven had already gone with slice 5 (the winners reads). The admin session screen reads its games from the prop and drops a colour effect its handlers already covered; the host screen resets the prize text and the no-pot state during render; the claim recovery effect stays, with the rule switched off for that one line, because moving it would change how a claim reopens.

- **Release each slice as soon as its checks pass. Nothing is held back for a date** (Peter, 15 December 2026). The one thing to check first is that nobody is playing: a read-only `select count(*) from game_states where status = 'in_progress'` on production must be 0.
- Each slice: gates green, pull request, CI green, look at the Vercel preview, merge, then check production is serving that exact commit and open `/host`, `/tv` and `/play`.
- To undo a slice, revert its pull request. No database change means a revert is complete.

**One check on the real phone after slice 3 is live.** In a test session, never a real one: call ten numbers open and sideways, start a claim, tap two numbers, fold the phone, tap two more, open it upright, finish the claim, record the winner, continue. Do it once in Safari and once from the Home Screen icon.

## 8. Recipe for running the app locally

- **Database:** a local Supabase stack with its own project id and ports, with every migration in `supabase/migrations` applied. Never a real project. Leave out what the app does not use, `supabase start -x logflare,vector,studio,storage-api,imgproxy,edge-runtime,postgres-meta`: a busy Mac slows the app enough to make tests fail. Other projects' databases may be running in the same Docker: leave them alone.
- **Environment for `npm run build`:** the local URL and keys, `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_SITE_URL` as `http://localhost:3100`, Cloudflare's published always-pass Turnstile test keys, and `AUDIT_HMAC_KEY` as `v1:` plus 64 random hex characters. The events key is not needed locally. Then `npx next start -p 3100`.
- **Sign in without the form:** create a user with the admin API, set `profiles.role` to `admin`, call `signInWithPassword` through `createServerClient` from `@supabase/ssr` with a `setAll` that collects the cookies, and add them to the browser context for `localhost` with `secure: false`. The app's own sign-in sets secure cookies, which WebKit drops over plain http.
- **Seed:** one `ready` session dated today, a standard game (Line, Two Lines, Full House), a snowball game with one stage (Full House) linked to a pot (current 60 calls, £200), and one game with the prize "4 Tickets to Music Bingo". `prizes` is keyed by stage name. Every game needs its `game_states` row.
- **Calling numbers:** leave at least 450ms between taps. The server refuses anything under 400ms with "Just a moment, that was too quick", and a faster test looks as if it passed while most calls were refused.
- **Claims:** wait until the squares are enabled before tapping. Run tests that use the same game one after another, not together.
- **Buttons:** Next number reads "Call the first number" before the first ball.
- **Engine:** WebKit for every phone size, Chromium for 1440x900.
- **The real thing:** Xcode on this Mac has the iPhone Duo simulator (iOS 27.3). It opens `http://localhost:3100` in Safari, and can be opened, half opened, folded and turned. An icon added to its Home Screen keeps its own sign-in.

## 9. Looked at and left alone

| Finding | Why it is left |
|---|---|
| Guests' phones ask for updates 40 times a minute each (60 on a snowball) even with the live feed working | Measured. The load is tiny at this size, and the polling is what rescues a phone when the feed drops |
| The host's 10-second check-in bumps the game's version and pushes an update to every screen | Measured. Harmless, and the fix would change a database trigger every game depends on |
| A lost reply to Undo, then Undo again, could take off two balls | Read in the code. It needs the hold-to-confirm, twice, on a dialog that names the ball. The fix needs a migration |
| After a lost reply to Next number, the next tap does nothing | Seen. It is the protection against drawing two balls, and the message says so |
| Tying control to one device instead of one person | Needs a migration, and would get in the way of moving between phone and laptop. 5a removes the annoyance |
| Combining several database trips for break, resume and next stage | Only suspected slow. Local timings prove nothing about the pub's signal |
| Errors on guests' phones and the TV are not recorded | True, but a public way to send error reports needs its own design |
| The app has no web app manifest, so an icon added on one page shows Safari's small bar on the others | Seen. The layout fits with or without that bar |
| Wide admin tables on a phone, admin backup loading every game | Cosmetic or years away at this volume |
| Two extra entries in production's migration history (`20261110194041`, `20261110194220`) | They are the combined copies of migrations the repo already has. Production's tables, rules, triggers, indexes, functions and permissions were compared with the repo and match. Never use `supabase db push` here: it compares the two histories |

## 10. What was and was not checked

Everything in slice 3's "Done when" was run in WebKit on the finished patch. On Apple's simulator, with the same code: calling and claiming, sideways and upright, in Safari and from a Home Screen icon beside the strip; half open; folding and opening in the middle of a claim, with every tapped number kept; recording a winner; and the keyboard over the winner dialog (the prize box stays in view, and the tick on the keyboard brings the Confirm button back). The "Starting the check" state was added after the simulator checks, and was checked in WebKit.

Since then `npm run test:e2e` (`tests/e2e/`) runs all of slice 3's and slice 5's checks in WebKit and Chromium on this Mac. It is not part of CI.

Not checked:

- a real iPhone Duo;
- two windows side by side on the Duo (385x571 was checked in WebKit only);
- the session, staff and account admin screens, which were read, not used.
