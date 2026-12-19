// Run by Next.js when the server starts, and for every error a page, route or action throws. Both do
// nothing without a DSN, and neither can stop the app (src/lib/sentry/instrumentation-hooks.ts).
import { createInstrumentation } from './lib/sentry/instrumentation-hooks';
import { getSentrySettings } from './lib/sentry/settings';

const hooks = createInstrumentation({
  enabled: () => getSentrySettings().enabled,
  // Fetched only when reporting is on, so a build without a DSN never loads the Sentry package.
  loadServer: () => import('./lib/sentry/server'),
});

export const register = hooks.register;
export const onRequestError = hooks.onRequestError;
