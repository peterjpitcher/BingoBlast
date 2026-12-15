---
paths:
  - "src/components/**"
  - "src/app/**/*.tsx"
  - "src/app/globals.css"
  - "src/hooks/**"
  - "src/lib/build-check.ts"
---

# Frontend and design system

- **Tailwind v4** (`@import "tailwindcss"`, then `@import "@anchor-nights/kit/tokens.css"` and `@source` for the kit in `src/app/globals.css`). The kit's `@theme inline` names the utilities (`anchor-*` colours, `line*` hairlines, `rounded-card`, `rounded-input`, `shadow-gold`, `font-display`, `font-script`, `text-tv-*`, the `animate-*` rises and fades). `globals.css` adds only Cash Bingo's own: `animate-ball-in`, `.text-destructive` and the recent-calls masks. No `tailwind.config.ts`. See "Design system" below.
- Fonts through `next/font/google` with the kit's variable names: DM Serif Display (`--font-dm-serif`), Outfit (`--font-outfit`), Clicker Script (`--font-clicker`). Icons are `lucide-react`.

## Design system (The Anchor brand, 1 Oct 2026)

The app is dark everywhere: deep green surfaces, cream text, gold accents. Components use the token names, never a hex or a Tailwind palette colour. The plan and the token table are in `tasks/todo.md`.

- **Primitives** from `@anchor-nights/kit/ui`: `Button` (`primary`, `outline`, `ghost`; `tone="quiet"` for Void, Delete, Sign out; one `primary` per view), `Card` (`accent`, `hover`), `Badge`, `Kicker`, `Input` (`fieldClass` for selects and textareas), `Modal` (centred dialog), `Sheet` (bottom sheet), `AnchorLogo`, `Grain`. Cash Bingo's own stay in `src/components/ui/bingo-ball.tsx`: `BingoBall` and `NumberChip` (sized by any CSS length). The host's phone header is `src/components/host/host-header.tsx`; the admin shell is `src/app/admin/layout.tsx`.
- **Type:** every `h1` to `h6` is DM Serif Display through the base layer and is never bolded (it has one weight). Ball numerals are Outfit 700. Kickers are the only ALL-CAPS text, through CSS: write them in sentence case.
- **Radii:** `rounded-card` (3px), `rounded-input` (6px), `rounded-full`. `cn()` comes from the kit (re-exported by `src/lib/utils.ts`), which registers the kit's radius, shadow and TV size names with tailwind-merge; `src/lib/utils.test.ts` checks those lists still match the kit's `tokens.css`.
- **Motion:** fades and short rises of 150 to 400ms. No pulse or bounce on content. Hover lifts are `motion-safe:`.
- **TV text** stays on the `text-tv-*` sizes through `tvText()` (from the kit, re-exported by `src/components/display/tv-text.ts`, which keeps Cash Bingo's `TV_SIZE`); off-scale sizes are `text-[length:clamp(...)]` in vh so 720p holds the floors.
- **Danger text on a dark surface** is `text-anchor-danger-text`. The brand danger (`anchor-danger`) is for fills and borders only: as text on a dark card it is about 2.4:1.
- **The build check reloads only when Cash Bingo says it is safe.** `src/hooks/use-build-check.ts` wraps the kit's `useBuildCheck` with this app's build id and the storage key `anchor-bingo:build-reloaded-for`; screens pass `isSafeToReload` (`isPublicReloadSafe` in `src/lib/build-check.ts` for the TV and phones, no claim open for the host). Storage keys keep the `anchor-bingo:` prefix.
- **Never put the object from `useConnectionHealth()` in a dependency array.** It is new on every render and re-renders once a second, so dependent effects were torn down every second: the 3 s poll never fired, the Realtime channel never subscribed, and live updates on the host screen died silently. Destructure `markPollSuccess`, `markPollFailure` and `markRealtimeStatus`; read `shouldShowBanner` and `shouldAutoRefresh` inline in JSX.
- **The book colour is a band, never a background.** The TV shows it as a strip under the top bar plus a labelled chip, the phone as a strip under its header and a dot, with the colour's name beside it. Text never sits on the book colour, which can be white or pale yellow, so never flood a screen with it; `checkRender()` in `scripts/check-render.js` reports `lowContrast` if anything unreadable slips through.
- **Destructive host steps are hold-to-confirm.** End the night, Undo last call and End game run only from the kit's `HoldButton` `onDone` (spec S4.2, row C-6), and their handlers return `false` on any refusal so the button never shows done. `tests/tv.test.ts` checks the wiring.

## The host's split view (iPhone Duo, tablets, laptops)

On an opened phone, a tablet or a laptop the host's live game splits into two panes: the controls, and the full 1 to 90 board (`src/components/host/number-board.tsx`, with `src/hooks/use-split-view.ts`). Folded, the screen is the old single column. Four variants in `src/app/globals.css` choose the layout:

- `split`: either kind of split (side by side or stacked).
- `split-wide`: at least 800px wide and 480px high. Side by side. The Duo sideways, tablets and laptops.
- `split-stack`: 640 to 799px wide and at least 760px high. One above the other. The Duo upright.
- `fold-wide`: 860 to 960px wide. The Duo sideways only.

`split` is written **first** in the file on purpose, so the other three win over it when both apply. It uses the block form of `@custom-variant` (with `@slot`) because the one-line form breaks at the comma in its media query. Do not reorder them or collapse it to one line.

The six measured rules for the Duo:

1. **Measure from the edge that does not move.** Sideways, the fold is 475.5px from the page's left edge. Upright, it is 475.5px from the bottom edge. Half the page width is wrong from the Home Screen icon, because the phone's 84px strip takes width off the right (the page is 867 wide there, 951 in Safari). Never use `50%`.
2. **Keep 34px clear at the bottom as a fixed number.** `env(safe-area-inset-bottom)` reads 34 in Safari but 0 from the icon.
3. **Do not add `viewport-fit=cover`.** The page then runs under the strip.
4. **Do not use viewport segments, device posture or any fold API.** Safari ships them off.
5. **Folding, opening and turning never reload the page.** All claim state stays in `GameControl`, never in a component that can unmount.
6. **Keep things people read or tap off the fold, keep the sides even, and do not rearrange the controls when the phone folds.** Only the board is added.

Folded, the live game looks as it did before the split view, with two exceptions: no sign out icon on the live game in any layout (`HostHeader` gets `showSignOut` false there; sign out stays on the host console), and a short "Starting the check…" state on a claim until taps count, in every layout. On a break opened, the break strip is hidden and the disabled Next number button reads "On break · calling paused".

**Any change to the host's live game must pass the browser tests** (`npm run test:e2e`, see `.claude/rules/testing.md`). They hold the fold position, the 44px buttons and the folded pictures.
