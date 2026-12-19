// Whether and how error reporting is switched on. Safe in the browser, never throws and imports nothing,
// so browser code that reads it stays small. It lives here and not in src/lib/env.ts, which validates and
// throws when it is imported. Each variable is named in full so that Next.js can build it in.

export interface SentrySettings {
  enabled: boolean;
  dsn: string | undefined;
  environment: string;
  release: string | undefined;
}

/** A Sentry address: https://key@host/number. Anything else is treated as "not set". */
export function isSentryDsn(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /^\w+$/.test(url.username) && url.password === '' && /^\/\d+$/.test(url.pathname);
  } catch {
    return false;
  }
}

/** On only in a production build with a well-formed DSN. A malformed one means off, never a failed build. */
export function getSentrySettings(): SentrySettings {
  const given = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;
  const dsn = given && isSentryDsn(given) ? given : undefined;
  return {
    enabled: dsn !== undefined && process.env.NODE_ENV === 'production',
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || 'local',
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
  };
}

/** What next.config.ts builds in, so that the browser's reports name the same deploy as the server's. */
export function readSentryLabels(
  source: Record<string, string | undefined> = process.env,
): Record<string, string> {
  return {
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: source.VERCEL_ENV || 'local',
    NEXT_PUBLIC_SENTRY_RELEASE: source.VERCEL_GIT_COMMIT_SHA || '',
  };
}
