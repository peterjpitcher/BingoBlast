// src/lib/explain-unreachable.ts
//
// Why a host's request could not reach the server (slice 5b).
//
// WHY THIS EXISTS
//   A host whose sign-in has gone sends a server action that the sign-in proxy
//   answers with a redirect to /login. The browser sees that as a failed
//   request, which lands in the same catch block as a dropped connection, so
//   the screen said "Could not reach the server... Check the connection" for
//   ever. No connection check could fix it: the host had to sign in again.
//
//   The browser's own auth client can tell the two apart. No session at all,
//   Auth answering 401 or 403, or Auth refusing the stored session, means the
//   host is signed out. Anything else (Auth unreachable too, a slow answer, an
//   unexpected error) keeps the connection message the screen already had.
//
//   Sending a signed-out host to sign in is safe: the game, the claim and the
//   calls are all held on the server, and the screen picks them up again.

/** What the host is told instead of "check the connection" when the real problem is the sign-in. */
export const SIGNED_OUT_MESSAGE = 'You have been signed out. The game is safe. Sign in to carry on.';

/** How long to wait for Auth's answer before keeping the connection message. */
export const SIGNED_OUT_CHECK_TIMEOUT_MS = 4000;

/**
 * Auth's own words for a stored session it will no longer accept. Auth answers
 * these with a 400 while it refreshes an expired session, before the session
 * has been dropped from the browser, so the status alone would miss them.
 */
const SESSION_ENDED_CODES: ReadonlySet<string> = new Set([
  'session_not_found',
  'session_expired',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'bad_jwt',
  'user_not_found',
]);

/** The shape of `supabase.auth.getUser()`'s answer that this reads. */
export interface UserAnswer {
  data: { user: unknown } | null;
  error: { name?: string; status?: number; code?: string } | null;
}

/** The part of the Supabase auth client this needs. */
export interface UserCheck {
  getUser(): Promise<UserAnswer>;
}

/** True when Auth's answer means the host is signed out, rather than that something is unreachable. */
export function isSignedOutAnswer(answer: UserAnswer): boolean {
  const { data, error } = answer;
  if (error) {
    // No session stored in the browser at all: nothing was sent to Auth.
    if (error.name === 'AuthSessionMissingError') return true;
    if (error.status === 401 || error.status === 403) return true;
    return typeof error.code === 'string' && SESSION_ENDED_CODES.has(error.code);
  }
  return !data?.user;
}

/**
 * The message for a request that could not reach the server: the signed-out
 * message if that is why, otherwise `fallback` unchanged. Never throws, and
 * never waits longer than `timeoutMs` for Auth.
 */
export async function explainUnreachable(
  auth: UserCheck,
  fallback: string,
  timeoutMs: number = SIGNED_OUT_CHECK_TIMEOUT_MS,
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      auth.getUser(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    if (answer === null) return fallback;
    return isSignedOutAnswer(answer) ? SIGNED_OUT_MESSAGE : fallback;
  } catch {
    return fallback;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
