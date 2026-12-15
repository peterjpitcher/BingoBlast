# CLAUDE.md: Anchor Bingo

Workspace standards live in `/Users/peterpitcher/Cursor/CLAUDE.md`: read that first. `AGENTS.md` here is a symlink to this file, so Codex and Cursor read the same rules. This file holds only what is unique to this repo.

## Stack

- **Next.js 16.5**, React 19.2. Middleware is the Next 16 `proxy()` export in `src/proxy.ts`, not `middleware.ts`.
- Supabase via `@supabase/ssr`; `zod`, `qrcode.react`. Vercel. Linked Supabase project ref `bcmorqsgeumtmhvctvgu`.
- Server actions return `ActionResult<T>` (`src/types/actions.ts`): `conflict: true` means the state moved under the caller, so refresh rather than fail. Branch on `code`, never on `error` text.

## Commands

```bash
npm run dev / build / start / lint / typecheck / test
npm run test:db          # supabase/tests/run.sh: migration replay + Postgres assertions
npm run verify           # lint, typecheck, test, build
npm run test:e2e         # browser tests for the host's live game: local only, needs Docker (see below)
```

`test:db` needs Docker and `psql` (throwaway `postgres:17`, never a real project). Docker works on the dev machine, so run it locally before pushing any migration; CI runs it too (`.github/workflows/ci.yml`). Without Docker, `run.sh` falls back to a temporary local Postgres 17 cluster. ESLint ignores `.claude/**` (worktrees).

`test:e2e` is not in CI and not in `verify`. Run it before any change to the host's live game: `bash tests/e2e/stack/stack.sh start`, `npm run test:e2e`, `bash tests/e2e/stack/stack.sh stop`. Notes in `tests/e2e/README.md`.

## What this app is

A **90-ball pub bingo control system** for The Anchor. Players use paper books: no digital cards, no per-player marking, no "join a card" QR flow, no 75-ball mode, no audio.

## Safety rules (always apply)

- **Staff are invite-only.** There is no sign-up route or action anywhere (`tests/auth.test.ts` checks). An admin issues an invite at `/admin/staff` and sends the copied link; the person sets a password at `/invite`. The Before User Created hook (`kit_before_user_created`) refuses any account no invite is creating, including one made in the Supabase dashboard. Leavers are deactivated at `/admin/staff` (role pending, sessions revoked), never deleted. Runbook: `docs/runbooks/staff-accounts.md`. Never default `profiles.role` to a role that can act; never re-enable public sign-up.
- **Winners are anonymous.** `winners.winner_name` is always the literal `'Anonymous'` (written by `record_winner_atomic`; no input exists). No historic names remain. `display_winner_name` is always `null`. Store no player-identifying data.
- **Admin vs host is a money boundary.** Hosts run the night; admins set up sessions and games, manage the pot, void winners and reset sessions. In RLS, `winners` UPDATE, `snowball_pots` UPDATE and `snowball_pot_history` INSERT are admin only. Hosts reach them only through `security definer` functions guarded by `assert_is_host()`: `set_winner_prize_given` (one column) and `settle_snowball_pot` (takes a game id, derives every value from the locked pot row). Never widen those policies: a host holds a real JWT and could `PATCH /rest/v1/...` any value. Call these and `call_next_number`, `void_last_number`, `record_winner_atomic`, `start_game`, `finish_game`, `end_night`, `begin_claim_check`, `set_claim_draft` and `check_claim` with the **cookie client, never the service role**: they read `auth.uid()`, null under `service_role`, and write it to audit columns or check the controller with it.

## Read when

- `docs/claude/stack-and-kit.md`: read before changing the shared kit, upgrading Next.js, or touching `package.json` dependencies.
- `docs/claude/routes.md`: read before adding or changing a route, page or API endpoint.
- `docs/claude/environment-variables.md`: read before adding, changing or debugging an environment variable, the QR origin, the error sink or the cron.
- `.claude/rules/testing.md`: read before writing or running tests (loads on `tests/**` and test files).
- `.claude/rules/auth-and-security.md`: read before touching sign-in, the proxy, security headers, cron or TV pairing (loads on those files).
- `.claude/rules/database.md`: read before writing a migration, RLS policy, table or direct `.update()` (loads on `supabase/**`, actions and `src/lib/**`).
- `.claude/rules/game-rules.md`: read before touching number calling, claims, winners, snowball, prizes or the night lifecycle (loads on host, admin, game and `supabase/**` files).
- `.claude/rules/frontend-design.md`: read before building or restyling any screen, the TV, host or phone UI (loads on components, pages, hooks and `globals.css`).
