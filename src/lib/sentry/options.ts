// The options the server and the browser share. Errors only: no tracing, no session replay, no feedback
// button, no personal data. Every event is scrubbed, then held to once in five minutes.
import type { BrowserOptions, ErrorEvent } from '@sentry/nextjs';
import { scrubBreadcrumb, scrubEvent } from './scrub';
import { getSentrySettings } from './settings';
import { createThrottle } from './throttle';

type DataCollection = NonNullable<BrowserOptions['dataCollection']>;

// Sentry 11 collects all of this unless told not to (sendDefaultPii, which older guides name, is gone).
const COLLECT_NOTHING = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: ['user-agent'] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies DataCollection;

export function sentryOptions() {
  const { dsn, environment, release } = getSentrySettings();
  const mayBeSent = createThrottle();
  return {
    dsn,
    environment,
    release,
    dataCollection: COLLECT_NOTHING,
    // It would otherwise change the words of a failed read that the app's own code looks at.
    enhanceFetchErrorMessages: false as const,
    // Counts of discarded events would otherwise be sent on their own, from a phone that is trying to save signal.
    sendClientReports: false as const,
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend(event: ErrorEvent): ErrorEvent | null {
      // Sentry drops the event if this throws, so a fault here can send nothing unscrubbed.
      const scrubbed = scrubEvent(event);
      return mayBeSent(scrubbed) ? scrubbed : null;
    },
  };
}
