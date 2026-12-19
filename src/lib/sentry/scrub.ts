// What may leave Anchor Bingo for Sentry. Every event passes scrubEvent first, in the browser and on the
// server. Pure, so each rule is tested on its own (scrub.test.ts).
//
// What is secret here: the staff invite token (the fragment of /invite#t=...), the password-recovery
// token_hash (the query of /auth/confirm), JWTs and bearer tokens, the cron, setup and error-sink
// secrets, Supabase and Turnstile keys, the six-digit code a pub TV shows while it is being paired, and
// contact details. Session, game and winner ids are uuids; they are not secrets (the TV's QR code shows
// one), but they name a night, so every uuid is masked, as the app's own error reporter already does
// (src/lib/report-error.ts). Player and team names are never stored by this app; their key names are
// blocked anyway. Free text cannot be proved clean, so this is a net under the app's own logging rules,
// not leave to log such things. The query string and fragment of any address are removed whole.
import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';

const REDACTED = '[redacted]';

// The query string and fragment of any address: nothing in one is needed to find a fault.
const ADDRESS_QUERY = /((?:https?:\/\/[^\s"'<>?#]+|\/[\w\-/.[\]:]+))[?#][^\s"'<>)]*/gi;
// postgres://user:password@host, and the same in any other address.
const ADDRESS_LOGIN = /([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi;
// The invite link is /invite#t=<token>. Whatever the address round it, the pair goes.
const INVITE_FRAGMENT = /#t=[^\s"'<>&]*/g;
// code=..., state=... and the like left in text with no address round them. Only these exact names, so
// that error_code=190 is kept.
const SECRET_PAIR =
  /(?<![A-Za-z0-9_])((?:oauth_|auth_|access_|refresh_|id_|client_|app_)?(?:code|state|token|token_hash|secret|signature|password)|sig|api_?key|apikey|x-amz-signature)=[^&\s"'<>]+/gi;
// "pairing code 123456": the six digits a TV shows and a host types in.
const PAIRING_CODE = /(\b(?:pairing |pair )?code\W{0,4})\d{6}\b/gi;
const BEARER = /\bBearer\s+[\w.~+/=-]+/gi;
const JWT = /\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]*/g;
const SUPABASE_KEY = /(?<![\w-])(?:sbp_[A-Za-z0-9]{16,}|sb_(?:secret|publishable)_[A-Za-z0-9_-]{10,})/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL = /[\w.%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const UK_PHONE = /(?<![\w.+-])(?:(?:\+|00)44[\s-]?\(?0?\)?|0)(?:[\s-]?\d){9,10}(?![\w-])/g;
const WORLD_PHONE = /(?<![\w.+-])\+\d(?:[\s-]?\d){7,14}(?![\w-])/g;
const CARD_NUMBER = /(?<![\w.-])\d(?:[ -]?\d){12,18}(?![\w-])/g;
// Prize and pot amounts, masked as the app's own reporter masks them.
const POUNDS = /£\s?\d[\d,]*(?:\.\d+)?/g;
// Any other token, signature or hash. A uuid is 36 characters, so it is dealt with on its own above.
const LONG_SECRET = /(?<![\w-])[A-Za-z0-9_-]{40,}(?![\w-])/g;
// Postgres quotes the row it refused: Key (email)=(a@b.test), Failing row contains (...), and
// invalid input syntax for type uuid: "the value".
const DB_KEY_VALUE = /\bKey \([^)]*\)=\([^)]*\)/g;
const DB_FAILING_ROW = /\bFailing row contains \(.*\)/g;
const DB_BAD_INPUT = /(\binvalid input (?:syntax|value) for [^:"\n]*: )"[^"]*"/g;
// JSON.parse quotes the start of the text it could not read: Unexpected token 'a', "text..." is not valid JSON.
const JSON_SNIPPET = /(\bUnexpected token [^,\n]*, )"[^"]*"( is not valid JSON)/g;

const SECRET_KEY =
  /(^|[_\-.])(name|email|phone|mobile|team|player|nickname|claimant|password|passwd|secret|token|authorization|cookies?|api[_-]?key|signature|hash|card|address|postcode|body|jwt|bearer|credentials?|pairing)([_\-.]|$)|^pairing|(name|email|phone|token|secret|password|key|hash|cookie|signature|jwt)$|(oauth|auth)[_-]?(code|state)$/i;
const MOST_DEPTH = 6;

/** Free text with every address query, token, key, number and contact detail taken out. */
export function scrubText(text: string): string {
  return text
    .replace(DB_FAILING_ROW, 'Failing row contains ([redacted])')
    .replace(JSON_SNIPPET, `$1"${REDACTED}"$2`)
    .replace(DB_KEY_VALUE, 'Key ([redacted])')
    .replace(DB_BAD_INPUT, `$1"${REDACTED}"`)
    .replace(ADDRESS_LOGIN, `$1${REDACTED}@`)
    .replace(ADDRESS_QUERY, '$1')
    .replace(INVITE_FRAGMENT, `#t=${REDACTED}`)
    .replace(SECRET_PAIR, `$1=${REDACTED}`)
    .replace(PAIRING_CODE, `$1${REDACTED}`)
    .replace(BEARER, `Bearer ${REDACTED}`)
    .replace(JWT, REDACTED)
    .replace(SUPABASE_KEY, REDACTED)
    .replace(UUID, '[uuid]')
    .replace(EMAIL, '[email]')
    .replace(UK_PHONE, '[phone]')
    .replace(WORLD_PHONE, '[phone]')
    .replace(CARD_NUMBER, '[number]')
    .replace(POUNDS, '[amount]')
    .replace(LONG_SECRET, REDACTED);
}

// Sentry's own context fields whose names end in "name" and say what is running, not who.
const PLAIN_NAMES = new Set(['name', 'kernel_name', 'server_name']);

function scrubValue(value: unknown, depth: number, key = ''): unknown {
  if (value === null || value === undefined) return value;
  if (SECRET_KEY.test(key) && !PLAIN_NAMES.has(key)) return REDACTED;
  if (typeof value === 'string') return scrubText(value);
  if (typeof value !== 'object') return value;
  if (depth >= MOST_DEPTH) return '[too deep]';
  if (Array.isArray(value)) return value.map((each) => scrubValue(each, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([name, each]) => [name, scrubValue(each, depth + 1, name)]),
  );
}

/** Anything a caller may hand to Sentry as extra data: nothing in it is trusted. */
export function scrubRecord<T extends object>(record: T): T {
  return scrubValue(record, 0) as T;
}

const KEPT_BREADCRUMBS = new Set(['navigation', 'fetch', 'xhr', 'http']);
const KEPT_BREADCRUMB_DATA = ['method', 'status_code', 'url', 'from', 'to'];

/** Only where the browser or server went, never what was pressed or typed. Console lines go too. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (!KEPT_BREADCRUMBS.has(breadcrumb.category ?? '')) return null;
  const { category, type, level, timestamp, data } = breadcrumb;
  const kept = Object.entries(data ?? {}).filter(([name]) => KEPT_BREADCRUMB_DATA.includes(name));
  return { category, type, level, timestamp, data: scrubRecord(Object.fromEntries(kept)) };
}

/** The event as it may be sent. The event given is not changed. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const next: ErrorEvent = { ...event };

  if (next.request) {
    // The address and the kind of browser. Never a cookie, a body, a query or any other header.
    const agent = Object.entries(next.request.headers ?? {}).find(([name]) => name.toLowerCase() === 'user-agent');
    next.request = {
      ...(next.request.method ? { method: next.request.method } : {}),
      ...(next.request.url ? { url: scrubText(next.request.url) } : {}),
      ...(agent ? { headers: { 'User-Agent': agent[1] } } : {}),
    };
  }
  if (next.message) next.message = scrubText(next.message);
  if (next.logentry) next.logentry = { message: scrubText(next.logentry.message ?? '') };
  if (next.transaction) next.transaction = scrubText(next.transaction);
  if (next.exception?.values) {
    next.exception = {
      values: next.exception.values.map((value) => ({
        ...value,
        ...(value.value ? { value: scrubText(value.value) } : {}),
        ...(value.stacktrace?.frames
          ? {
              stacktrace: {
                ...value.stacktrace,
                frames: value.stacktrace.frames.map((frame) => ({
                  ...frame,
                  vars: undefined,
                  ...(frame.filename ? { filename: scrubText(frame.filename) } : {}),
                  ...(frame.abs_path ? { abs_path: scrubText(frame.abs_path) } : {}),
                })),
              },
            }
          : {}),
      })),
    };
  }
  if (next.breadcrumbs) {
    next.breadcrumbs = next.breadcrumbs.map(scrubBreadcrumb).filter((each) => each !== null);
  }
  if (next.extra) next.extra = scrubRecord(next.extra);
  if (next.contexts) next.contexts = scrubRecord(next.contexts);
  if (next.tags) next.tags = scrubRecord(next.tags);
  // Ids only: no name, and no internet address.
  if (next.user) next.user = next.user.id ? { id: String(next.user.id) } : undefined;
  return next;
}
