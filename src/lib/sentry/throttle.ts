// The same fault is sent to Sentry once in five minutes from one server or browser. A database that is
// down for an hour would otherwise use up the month's allowance and hide the next fault. The server's
// own log still holds every one.
import type { ErrorEvent } from '@sentry/nextjs';

const QUIET_MS = 5 * 60_000;
const MOST_FAULTS = 200;

/** What makes two events the same fault: what went wrong, and which route it was in. */
function faultOf(event: ErrorEvent): string {
  const last = event.exception?.values?.at(-1);
  return [last?.type, last?.value, event.message, event.tags?.route, event.transaction].join('|');
}

export function createThrottle(clock: () => number = () => Date.now()): (event: ErrorEvent) => boolean {
  // In the order they were last sent.
  const sent = new Map<string, number>();
  return (event) => {
    const at = clock();
    const fault = faultOf(event);
    const before = sent.get(fault);
    if (before !== undefined && at - before < QUIET_MS) return false;
    sent.delete(fault);
    if (sent.size >= MOST_FAULTS) {
      const [oldest] = sent.keys();
      if (oldest !== undefined) sent.delete(oldest);
    }
    sent.set(fault, at);
    return true;
  };
}
