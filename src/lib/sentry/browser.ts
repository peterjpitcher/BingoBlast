// The browser's half of error reporting, small enough for every screen. Sentry itself is fetched after
// the first error and not before, so a page with nothing wrong never loads it. Nothing here throws,
// nothing on a screen waits for it, and it never touches a poll, a timer or a realtime channel: a host
// screen, a player phone and the big screen behave the same with reporting on, off or unreachable.
// Does nothing at all in a build without a DSN.
import { isConnectionFault } from './expected';
import { getSentrySettings } from './settings';

interface BrowserClient {
  send(error: unknown, handled: boolean): void;
}

export interface BrowserReporterDeps {
  enabled: () => boolean;
  /** Fetches Sentry. Not called until an error that may be reported has happened. */
  load: () => Promise<BrowserClient>;
  /** True when the device knows it has no connection. */
  offline: () => boolean;
  clock: () => number;
}

type Waiting = { error: unknown; handled: boolean };

const MOST_WAITING = 5;
// A loop of faults must not become a loop of fetches. Sentry holds the same fault to once in five
// minutes (src/lib/sentry/throttle.ts); this holds different ones to a few in the same minutes.
const MOST_PER_WINDOW = 10;
const WINDOW_MS = 5 * 60_000;

function isExpected(error: unknown): boolean {
  if (isConnectionFault(error)) return true;
  // A fault on the server, which the server has reported with its real words.
  return Boolean(error && typeof error === 'object' && 'digest' in error && (error as { digest?: unknown }).digest);
}

export function createBrowserReporter(deps: BrowserReporterDeps) {
  const waiting: Waiting[] = [];
  let sentAt: number[] = [];

  async function sendWaiting(): Promise<void> {
    try {
      const client = await deps.load();
      for (const { error, handled } of waiting.splice(0)) {
        try {
          client.send(error, handled);
        } catch {
          // One report failing does not stop the rest.
        }
      }
    } catch {
      // Not fetched, or it threw: what is waiting goes with the next error.
    }
  }

  /** `handled` is false for an error nothing caught. */
  function reportBrowserError(error: unknown, handled = true): void {
    try {
      // No connection at all: the report could not be sent, and the screen already says so.
      if (!deps.enabled() || deps.offline() || isExpected(error)) return;
      const at = deps.clock();
      sentAt = sentAt.filter((each) => at - each < WINDOW_MS);
      if (sentAt.length >= MOST_PER_WINDOW) return;
      sentAt.push(at);
      if (waiting.length >= MOST_WAITING) waiting.shift();
      waiting.push({ error, handled });
      void sendWaiting();
    } catch {
      // Reporting is never the page's fault.
    }
  }

  /** Listens for errors nothing caught. Called once, from src/instrumentation-client.ts. */
  function startBrowserReporting(target: Pick<EventTarget, 'addEventListener'> = globalThis): void {
    try {
      if (!deps.enabled()) return;
      target.addEventListener('error', (event) => {
        // A picture or script that did not load has no error, and neither has another site's script.
        const { error } = event as ErrorEvent;
        if (error) reportBrowserError(error, false);
      });
      target.addEventListener('unhandledrejection', (event) =>
        reportBrowserError((event as PromiseRejectionEvent).reason, false),
      );
    } catch {
      // Not listening is no reason to stop the page.
    }
  }

  return { reportBrowserError, startBrowserReporting };
}

const reporter = createBrowserReporter({
  enabled: () => getSentrySettings().enabled,
  load: () => import('./browser-client'),
  offline: () => typeof navigator !== 'undefined' && navigator.onLine === false,
  clock: () => Date.now(),
});

export const reportBrowserError = reporter.reportBrowserError;
export const startBrowserReporting = reporter.startBrowserReporting;
