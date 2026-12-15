// Browser tests for the host's live game screen (`npm run test:e2e`).
//
// Local only: they need Docker, the Supabase CLI and a few minutes, and they are
// not part of CI or `npm test` (Node's runner only picks up `*.test.ts`; these
// are `*.spec.ts`). See tests/e2e/README.md.
//
// By default this builds the app against the local test database and starts it,
// so the tests always run the code in the working tree. `E2E_BASE_URL` points
// them at a server that is already running instead (used to take the folded
// baseline pictures from a build of the commit before the split view).
import { defineConfig } from '@playwright/test'
import { baseUrl, E2E_PORT, loadStack } from './tests/e2e/support/stack'

const external = Boolean(process.env.E2E_BASE_URL)
const stack = loadStack()

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  // One worker, in order: the tests share the same pretend games, and a slow
  // machine must never make two of them fight over one.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  // Generous on purpose: this Mac is shared and often busy. A slow page is waited
  // for, never retried.
  timeout: 240_000,
  expect: {
    timeout: 30_000,
    toHaveScreenshot: { threshold: 0.1, maxDiffPixels: 0, animations: 'disabled', caret: 'hide' },
  },
  reporter: [['list']],
  // A missing baseline picture is a failure, never a silent first write. Pass
  // --update-snapshots on purpose (see tests/e2e/folded.spec.ts) to take them.
  updateSnapshots: 'none',
  snapshotPathTemplate: '{testDir}/baseline/{arg}{ext}',
  globalSetup: './tests/e2e/support/global-setup.ts',
  use: {
    baseURL: baseUrl(),
    viewport: { width: 951, height: 585 },
    deviceScaleFactor: 1,
    hasTouch: true,
    actionTimeout: 30_000,
    navigationTimeout: 90_000,
    trace: 'off',
  },
  projects: [
    { name: 'webkit', use: { browserName: 'webkit' }, testIgnore: '**/*.chromium.spec.ts' },
    { name: 'chromium', use: { browserName: 'chromium' }, testMatch: '**/*.chromium.spec.ts' },
  ],
  webServer: external
    ? undefined
    : {
        command: `npm run build && npx next start -p ${E2E_PORT}`,
        url: baseUrl(),
        reuseExistingServer: process.env.E2E_REUSE_SERVER === '1',
        timeout: 900_000,
        stdout: 'ignore',
        stderr: 'pipe',
        env: {
          NEXT_PUBLIC_SUPABASE_URL: stack.apiUrl,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: stack.anonKey,
          SUPABASE_SERVICE_ROLE_KEY: stack.serviceRoleKey,
          NEXT_PUBLIC_SITE_URL: baseUrl(),
          NEXT_PUBLIC_APP_URL: baseUrl(),
          // Cloudflare's published always-pass test keys.
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
          TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
          // Any 64 hex characters: it only hashes test emails.
          AUDIT_HMAC_KEY: `v1:${'0123456789abcdef'.repeat(4)}`,
        },
      },
})
