---
paths:
  - "tests/**"
  - "src/**/*.test.ts"
  - "supabase/tests/**"
---

# Testing

- **Tests use Node's native runner** (`node --test --import tsx`), not Jest or Vitest: `src/lib/*.test.ts` (pure helpers) and `tests/*.test.ts` (app wiring: `tests/auth.test.ts` proves no sign-up path, the fail-closed sign-in forms, the proxy matcher and the cron guard; `tests/tv.test.ts` proves `/tv` fails closed to "Reconnecting" and the hold-to-confirm wiring). `npm test` pins `TZ=Europe/London`, `npm run test:utc` runs the same suite in UTC; both run in CI. `tests/support/server-only-stub.mjs` lets server-only modules load under Node. Mock Supabase or stub `fetch`; never hit a real database.
