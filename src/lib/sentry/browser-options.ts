// What the browser's Sentry is started with. Takes the SDK as an argument and starts nothing, so that
// src/lib/sentry/browser-options.test.ts can run it against the real browser SDK (in a test, Node resolves
// @sentry/nextjs to its server build, which has no browser integrations). Never imported by a page: it
// comes with src/lib/sentry/browser-client.ts, after a first error.
import type * as NextjsSdk from '@sentry/nextjs';
import { sentryOptions } from './options';

/** The app's own route, so that the browser talks only to the app (src/app/api/monitoring/route.ts). */
export const TUNNEL = '/api/monitoring';

/** The parts of the SDK used here, which @sentry/browser has as well. */
export type BrowserSdk = Pick<
  typeof NextjsSdk,
  'dedupeIntegration' | 'eventFiltersIntegration' | 'httpContextIntegration' | 'linkedErrorsIntegration'
>;

export function browserOptions(sdk: BrowserSdk) {
  return {
    ...sentryOptions(),
    tunnel: TUNNEL,
    // In place of Sentry's own list, which also wraps every timer, listener and fetch and notes every tap.
    defaultIntegrations: [
      sdk.eventFiltersIntegration(),
      sdk.linkedErrorsIntegration(),
      sdk.dedupeIntegration(),
      sdk.httpContextIntegration(),
    ],
  };
}
