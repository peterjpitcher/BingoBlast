---
paths:
  - "src/proxy.ts"
  - "src/lib/auth/**"
  - "src/lib/tv-pairing.ts"
  - "src/app/auth/**"
  - "src/app/admin/staff/**"
  - "src/app/tv/**"
  - "src/app/api/**"
  - "src/app/login/**"
  - "src/app/invite/**"
  - "src/app/pending/**"
  - "src/app/forgot-password/**"
  - "src/app/account/**"
  - "next.config.ts"
  - "vercel.json"
  - "tests/auth.test.ts"
---

# Auth and security

**Auth** (the workspace auth standard through `@anchor-nights/kit/auth` v2, spec C-5). `src/proxy.ts` is the kit's `createAuthProxy`, on the staff and sign-in pages only (`/admin`, `/host`, `/account`, `/login`, `/pending`, `/forgot-password`, `/auth`, `/invite`). It refreshes the session with `getUser()`, carries the rotated cookies onto every response, redirects included (the mid-shift log-out lesson), routes by `current_staff_role()` (anonymous to `/login`; pending, deactivated, banned or no profile to `/pending`; a host on `/admin` to `/host`) and answers 503 when Auth or the role lookup is down. Pages and Server Actions check again: pages through `authHelpers().requireRole()` or `readStaffProfile()` (`src/lib/auth/staff-role.ts`, the caller's role from `current_staff_role()`, never a profiles read). The kit is wired once in `src/lib/auth/server.ts` (config built lazily, so a missing variable fails the request closed with "sign-in is unavailable", never open); the `'use server'` wrappers are `src/app/auth/actions.ts` and `src/app/admin/staff/actions.ts`; the service-role client is `src/lib/supabase/admin.ts` (server only).
- **Headers.** `next.config.ts` sends the kit's `securityHeaders()` on every route, CSP in report-only mode. Exceptions: `script-src` and `style-src` allow `'unsafe-inline'` (Next.js inline bootstrap scripts and the inline styles the TV layout sets). Owner Peter; review quarterly, and move to `cspMode: 'enforce'` once reports are clean. There is no CSP report endpoint yet.
- **Daily clean-up.** `vercel.json` runs `/api/cron/auth-maintenance` at 03:30 UTC (one cron, free tier): `pruneAuthData()`, `reconcileInvites()` and the pairing's `prunePairing()` (codes after a day, attempts after 30 days, removed TVs after 12 months).
- **TV pairing** (spec S3.1, row C-6). Wired once in `src/lib/tv-pairing.ts` (built lazily like the auth config; `resolveTvPageView` fails closed to "Reconnecting"). The device cookie holds a 256-bit token; only its SHA-256 is stored in `tv_devices`. Host or admin pairs (`src/app/tv/actions.ts`, `PairTvForm` on `/host`); only an admin removes (`TvDevicesPanel` on `/admin`). `/tv` and `/api/tv/pairing` stay off the proxy. Pairing stores IP addresses only to limit code guessing: 1 day on codes, 30 days on attempts (Peter approved, 7 Nov 2026).
- **Don't broaden the proxy matcher** to `/`, `/tv`, `/api/tv/*`, `/display/*`, `/player/*` or `/play`: that adds a Supabase round trip to every TV and phone refresh (`tests/auth.test.ts` checks).
- **Error tracking** (Sentry, `src/lib/sentry/`). Off unless `NEXT_PUBLIC_SENTRY_DSN` is well formed and the build is production. `POST /api/monitoring` is public and stays off the proxy matcher (the browser reports through it; `tests/sentry.test.ts` checks no `/api` entry is added); it passes only envelopes for our own project, size and rate limited. Every event goes through `scrubEvent` first; add a new secret-bearing address or key name to `src/lib/sentry/scrub.ts` and its test in the same change. Never import `@sentry/nextjs` from a page, component or hook: the browser client loads lazily after a first error.
