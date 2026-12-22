// Sentry on the server. Loaded only by src/instrumentation.ts, and only when a DSN is set. Server only.
import * as Sentry from '@sentry/nextjs';
import type { ErrorEvent } from '@sentry/nextjs';
import { after } from 'next/server';
import { isRefusalMessage, isStartUpNotice } from './expected';
import { sentryOptions } from './options';

const FLUSH_MS = 2_000;

// Sentry's other parts watch every request, query and fetch to time them. The app wants none of that
// wrapped round a call of a number or a claim check. CaptureConsole is added below, not kept from the
// defaults.
const KEPT_INTEGRATIONS = new Set([
  'InboundFilters',
  'EventFilters',
  'FunctionToString',
  'LinkedErrors',
  'Dedupe',
  'ContextLines',
  'Context',
  'OnUncaughtException',
  'OnUnhandledRejection',
]);

// The app has no logger of its own that Sentry could be given. Its failures reach the console in one of
// two shapes, and Sentry joins either to "[scope] [object Object]", which names nothing and would make
// every fault of one scope look like the same fault to the throttle:
//   console.error('[action:callNextNumber]', { message, code })   (the kit's reportError and logActionFailure)
//   console.error('[admin:resetSession]', { code, message })       (the admin actions)
const LOG_LEAD = /^\[[^\]\s]+\]$/;

interface LoggedLine {
  lead: string;
  message: string;
  code: string | undefined;
}

function readLoggedLine(event: ErrorEvent): LoggedLine | undefined {
  const args = event.extra?.arguments;
  if (!Array.isArray(args) || typeof args[0] !== 'string' || !LOG_LEAD.test(args[0])) return undefined;
  const detail: unknown = args[1];
  if (typeof detail === 'string') return { lead: args[0], message: detail, code: undefined };
  if (detail && typeof detail === 'object') {
    const { message, code } = detail as { message?: unknown; code?: unknown };
    if (typeof message === 'string') return { lead: args[0], message, code: typeof code === 'string' ? code : undefined };
  }
  return undefined;
}

/** A line the app logged, named by its scope and its own words. Anything else is returned as it came. */
export function nameLoggedError(event: ErrorEvent): ErrorEvent {
  const line = readLoggedLine(event);
  if (!line) return event;
  const message = `${line.lead} ${line.message}${line.code ? ` (${line.code})` : ''}`;
  const values = event.exception?.values;
  return {
    ...event,
    message,
    logentry: undefined,
    // The console call is also reported as a synthetic exception whose words are "[object Object]".
    ...(values?.length
      ? { exception: { values: values.map((each, at) => (at === values.length - 1 ? { ...each, value: message } : each)) } }
      : {}),
  };
}

/** A host action saying no on purpose: not sent (see expected.ts). */
export function isExpectedLine(event: ErrorEvent): boolean {
  const line = readLoggedLine(event);
  return line !== undefined && isRefusalMessage(line.message);
}

/** A server may be frozen once it has answered, so what is waiting goes first. The answer does not wait. */
function sendAfterAnswering(): void {
  try {
    after(async () => {
      await Sentry.flush(FLUSH_MS);
    });
  } catch {
    // Not inside a request: Sentry sends in its own time.
  }
}

/**
 * Starts Sentry on the server. `overrides` is for tests, which give it a transport that sends nowhere.
 */
export function startServerReporting(overrides: Partial<Sentry.NodeOptions> = {}): void {
  const options = sentryOptions();
  Sentry.init({
    ...options,
    beforeSend(event) {
      if (isStartUpNotice(event) || isExpectedLine(event)) return null;
      const kept = options.beforeSend(nameLoggedError(event));
      // Here, so that a direct console.error and a thrown error are both sent in time.
      if (kept) sendAfterAnswering();
      return kept;
    },
    enableOpenTelemetrySetup: false,
    integrations: (defaults) => [
      ...defaults.filter(({ name }) => KEPT_INTEGRATIONS.has(name)),
      // The app's console.error calls are its error log, and the kit's reportError writes one first. The
      // same Error object is never sent twice (Sentry marks one it has captured), so a thrown error that
      // Next also prints to the console is reported once.
      Sentry.captureConsoleIntegration({ levels: ['error'] }),
    ],
    ...overrides,
  });
}

export const captureRequestError = Sentry.captureRequestError;
