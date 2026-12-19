// Sentry in the browser. Never imported directly: src/lib/sentry/browser.ts fetches it after a first
// error, so that no page carries it until something has gone wrong.
import * as Sentry from '@sentry/nextjs';
import { browserOptions } from './browser-options';

Sentry.init(browserOptions(Sentry));

export function send(error: unknown, handled: boolean): void {
  Sentry.captureException(error, { mechanism: { handled, type: 'generic' } });
}
