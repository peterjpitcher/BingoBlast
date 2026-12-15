---
paths:
  - "tests/**"
  - "src/**/*.test.ts"
  - "supabase/tests/**"
---

# Testing

- **Tests use Node's native runner** (`node --test --import tsx`), not Jest or Vitest: `src/lib/*.test.ts` (pure helpers) and `tests/*.test.ts` (app wiring: `tests/auth.test.ts` proves no sign-up path, the fail-closed sign-in forms, the proxy matcher and the cron guard; `tests/tv.test.ts` proves `/tv` fails closed to "Reconnecting" and the hold-to-confirm wiring). `npm test` pins `TZ=Europe/London`, `npm run test:utc` runs the same suite in UTC; both run in CI. `tests/support/server-only-stub.mjs` lets server-only modules load under Node. Mock Supabase or stub `fetch`; never hit a real database.
- **Browser tests** (Playwright, `tests/e2e/*.spec.ts`, 82 tests) cover the host's live game: the opened iPhone Duo split view, tablets, laptops and the folded screen. `npm run test:e2e`. **Local only**: not in CI, and `npm test` never picks them up (`*.spec.ts`, not `*.test.ts`). They need Docker and the Supabase CLI. Start the throwaway stack first (`bash tests/e2e/stack/stack.sh start`, project `cashbingo-e2e`, never a real project) and stop it after (`bash tests/e2e/stack/stack.sh stop`). Run them before any change to the host's live game screen. The folded baseline pictures in `tests/e2e/baseline/` may only be retaken from commit `2b4bde9`; `tests/e2e/README.md` says how. Read that README before running or editing them.
