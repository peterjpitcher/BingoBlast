// What src/instrumentation.ts does, with its two dependencies handed in so that each path can be tested:
// whether reporting is on, and how to fetch the server's half of Sentry. Neither hook can throw: an error
// thrown by register() would stop the server from starting.
import type { Instrumentation } from 'next';

interface ServerReporting {
  startServerReporting(): void;
  captureRequestError: Instrumentation.onRequestError;
}

export interface InstrumentationDeps {
  enabled: () => boolean;
  loadServer: () => Promise<ServerReporting>;
}

export function createInstrumentation({ enabled, loadServer }: InstrumentationDeps): {
  register: () => Promise<void>;
  onRequestError: Instrumentation.onRequestError;
} {
  return {
    async register() {
      try {
        if (!enabled()) return;
        const { startServerReporting } = await loadServer();
        startServerReporting();
      } catch {
        // The app runs without error reporting.
      }
    },
    async onRequestError(error, request, context) {
      try {
        if (!enabled()) return;
        const { captureRequestError } = await loadServer();
        await captureRequestError(error, request, context);
      } catch {
        // The same.
      }
    },
  };
}
