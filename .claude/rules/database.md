---
paths:
  - "supabase/**"
  - "src/lib/supabase/**"
  - "src/app/**/actions.ts"
  - "src/lib/**/*.ts"
  - "src/types/**"
---

# Database

- **The active-staff gate.** Every table `authenticated` can reach carries the restrictive RLS policy `active_staff_gate` (`is_active_staff()`: role admin or host, not deactivated, Auth user not banned or deleted). A leaver or a pending account with a still-valid JWT reads nothing. A new table that `authenticated` can reach needs the gate in the same migration; `supabase/tests/kit-auth.test.sql` runs the kit's audit query and fails otherwise. Anon policies are untouched, so the TV and phones read as before.
- **Profiles.** A signed-in account reads only its own profile; an active admin reads all (`kit_profiles_read_own`, `kit_profiles_admin_read`). Nobody signed in can change a role or `deactivated_at`, an admin included: the `kit_profiles_guard` trigger refuses it, and role changes go through the kit's admin actions with the service role.
**Data.** Tables: `sessions`, `games`, `game_states`, `game_states_public` (trigger-synced public mirror), `winners`, `snowball_pots`, `snowball_pot_history`, `profiles` (with `deactivated_at`), `auth_audit` (sign-in audit, append-only, admins read), `invites`, `recovery_grants` (service role only), `app_errors` (redacted error reports: service role writes, admins read through `list_app_errors_safe`, anon and authenticated hold no privilege), `tv_devices`, `tv_pairing_codes`, `tv_pairing_attempts` (the kit's TV pairing: service role only, RLS on with no policies, reached through the `kit_tv_*` functions). Both state tables carry `state_version`, bumped by trigger on every write. Public pages subscribe to `game_states_public` over Realtime with a polling fallback and drop stale payloads with `isFreshGameState()`. Order by `state_version`, never `updated_at`. Action contract: `docs/architecture/server-actions.md`.
- **A `profiles` policy must never subquery `profiles`.** With the kit's policies in place (they wrap function calls in `(select ...)`), the baseline "Admins can update profiles." made every signed-in update of profiles fail with 42P17, infinite recursion. Decide who is an admin with `is_active_admin()` (SECURITY DEFINER), as `20261107090006_kit_auth_cash_profiles.sql` does.
- **Never report success on an update you have not proved landed.** A `.update()` without `.select()` that RLS filters out returns no error and no rows, so the action reported success while nothing was written (the "prize given" tick, and earlier the snowball pot). Every direct `.update()` must `.select()` and treat zero rows as an error, or use an RPC that returns the persisted value. The controller heartbeat (`src/lib/heartbeat.ts`) is the same: zero rows is `lost_control`, and the host screen re-reads the game.
- **`ALTER DEFAULT PRIVILEGES IN SCHEMA ...` cannot revoke PUBLIC's EXECUTE on functions.** Per-schema defaults only add to the global ones, and PUBLIC EXECUTE is a built-in global default. Use the global form (no `IN SCHEMA`, as in migration 20260929103001), and still write `revoke ... from public, anon` on every restricted function.
- **An enum value cannot be used in the migration that adds it.** `supabase db push` wraps each migration in a transaction; production rejected the combined migration (SQLSTATE 55P04, 25 Aug 2026). Use a later migration file.
