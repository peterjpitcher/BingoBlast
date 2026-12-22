// Faults that are not faults, so that they are not sent. A busy night produces these by the hundred, and
// they would use the month's allowance and hide the one that matters. Each is still in the server's own
// log (Vercel keeps it) and, for a browser, is a state the person can see on the screen.
//
// Three kinds:
//   - a browser that has lost its connection, or a realtime channel that dropped and is reconnecting:
//     phones in a pub with poor signal do this all night, and the report of it could not be sent anyway;
//   - the host actions saying no on purpose: a second host taking over, a tap that came too soon, a claim
//     already checked. src/app/host/actions.ts logs each as a failure line, and says in its own comments
//     that they are guards doing their job several times a night;
//   - Node's own notice when a server function starts from cold (see isStartUpNotice).

// What a dropped connection says, in each browser's words, what Supabase's realtime client says, and a page's
// own script that could not be fetched on a weak signal (a stale release is handled by the build check,
// src/hooks/use-build-check.ts, which reloads the screen).
const NO_CONNECTION =
  /Failed to fetch|Load failed|NetworkError|network connection was lost|Internet connection appears to be offline|Network request failed|fetch failed|request timed out|ERR_NETWORK|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|ERR_TIMED_OUT|\bWebSocket\b|\brealtime\b|CHANNEL_ERROR|\bTIMED_OUT\b|AuthRetryableFetchError|ChunkLoadError|Loading chunk [\w-]+ failed|Failed to load chunk|error loading dynamically imported module|Importing a module script failed/i;

function wordsOf(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const { name, message } = error as { name?: unknown; message?: unknown };
    return `${typeof name === 'string' ? name : ''}: ${typeof message === 'string' ? message : ''}`;
  }
  return '';
}

/**
 * True for an error that comes from having no connection, or from a read given up on. Handles Errors,
 * DOMExceptions (older Safari and jsdom do not count one as an Error), plain objects such as the ones
 * Supabase's client returns, strings, and the bare Event a failed WebSocket rejects with.
 */
export function isConnectionFault(error: unknown): boolean {
  if (typeof Event !== 'undefined' && error instanceof Event) return true;
  const name = error && typeof error === 'object' ? (error as { name?: unknown }).name : undefined;
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  return NO_CONNECTION.test(wordsOf(error));
}

/**
 * The refusal keys the database functions raise, which src/app/host/actions.ts maps to words for the host
 * (HOST_RPC_ERRORS). Left out on purpose: the three that map to the generic message (invalid_sequence,
 * attempt_required, claim_fields_protected), request_id_reused, and the four "could not read this game"
 * keys. Those are client bugs or real read failures, and are reported. tests/sentry.test.ts reads the
 * map and fails if a new key is neither here nor in that list, so a new refusal is decided, not forgotten.
 */
export const REFUSAL_KEYS: ReadonlySet<string> = new Set([
  'not_controller',
  'not_in_progress',
  'on_break',
  'paused_for_validation',
  'night_ended',
  'other_game_in_progress',
  'game_in_progress',
  'invalid_cash_jackpot',
  'cash_jackpot_not_allowed',
  'cash_jackpot_stage_count',
  'snowball_settled',
  'unknown_stage',
  'attempt_mismatch',
  'stale_attempt',
  'verdict_already_given',
  'already_undone',
  'not_paused',
  'number_out_of_range',
  'duplicate_numbers',
  'too_many_numbers',
  'wrong_count',
  'claim_not_checked',
  'claim_not_valid',
  'game_not_completed',
  'winner_void',
  'jackpot_already_won',
  'stage_mismatch',
  'too_soon',
  'no_more_numbers',
  'nothing_to_void',
  'winner_on_ball',
  'winner_not_found',
  'unauthorized',
]);

/**
 * The host-facing wording of those refusals, and of the others the actions raise themselves. failure(),
 * conflictFailure() and relayFailure() in src/app/host/actions.ts log the wording by default, and a
 * composite action relays the inner action's wording, so a refusal reaches the log as its words as often
 * as its key. tests/sentry.test.ts checks every wording in HOST_RPC_ERRORS that belongs to a refusal key
 * is here, so a reworded refusal is caught.
 */
export const REFUSAL_WORDINGS: ReadonlySet<string> = new Set([
  'Another host is now controlling this game.',
  'This game is not in progress.',
  'The game is on a break. Resume before calling.',
  'The game is paused for a claim check.',
  'This night has ended. An admin must set the session back to running before a game can start.',
  'Another game is still in progress. Finish that game first.',
  'A game is still in progress. End that game before ending the night.',
  'Please enter a valid cash jackpot amount, in pounds and pence.',
  'A jackpot amount can only be set when a jackpot game first starts, and this one has changed. Refreshed now.',
  'This jackpot game is not set to Full House only, so the cash amount cannot be applied. Ask an admin to set it to Full House only.',
  "This snowball game's pot has already been settled, so it cannot be re-opened.",
  "This stage is not set up for claim checking. Check the game's stages in Admin.",
  'Another claim is being checked on this game. Showing that claim now.',
  'The stage has moved on since this claim was started. Start a new claim check.',
  'This claim has already been checked. Use Check another claimant for a different claim.',
  'That ball has already been taken off. Checking the claim again.',
  'The game is no longer paused for this claim. Refreshed now.',
  'Each number must be between 1 and 90.',
  'A number was tapped twice. Clear the claim and tap each number once.',
  'Too many numbers for this stage. Untap one first.',
  'Tap exactly the numbers this stage needs, then check again.',
  'Check this claim before recording the winner.',
  'This claim is not a winner, so it cannot be recorded.',
  'The game has not finished yet, so the snowball pot cannot be settled.',
  'This win has been voided, so its prize cannot be marked as given.',
  'A snowball jackpot has already been recorded for this game.',
  'The live stage has moved on. Refreshing now.',
  'Just a moment, that was too quick.',
  'All 90 balls have been called.',
  'There is no ball to undo.',
  'Cannot undo because a winner was recorded on this ball. Void that winner in the Winners & prizes list, with a reason, then undo.',
  'Could not find that winner. Please reload.',
  'You do not have permission to do that.',
  // Raised by the actions themselves, not mapped from a key.
  'Another host is currently controlling this game.',
  'Another host has taken control of this game.',
  'The game changed while you were acting. Refreshed now.',
  'This game has already finished.',
  'Not authenticated',
  'Unauthorized: Host or Admin access required',
  'Only an admin can void a winner. Ask an admin to void it, then undo.',
  'Winner ID is required.',
  'Give a reason before voiding this winner.',
]);

/** The words the actions log for a refusal that is not a raised key or a host-facing wording. */
const REFUSAL_WORDS =
  /^(?:refused: |retry absorbed|not the controller|heartbeat matched no row|already settled for this game|expected stage \d+, found \d+$)/;

/** A logged action line: `[action:name] message`. The name is not needed to judge the message. */
export function isRefusalMessage(message: string): boolean {
  const text = message.trim();
  if (REFUSAL_WORDS.test(text) || REFUSAL_WORDINGS.has(text)) return true;
  return REFUSAL_KEYS.has(text.split(':')[0] ?? '');
}

// Node 22 writes this to stderr when a Vercel function starts from cold, so the console capture reports
// it as an error. Nothing is wrong. Only this exact notice, and only from the console capture on the
// server: any other warning, and the same words thrown or reported another way, are still sent.
const LOADER_NOTICE =
  /^\(node:\d+\) ExperimentalWarning: vm\.USE_MAIN_CONTEXT_DEFAULT_LOADER is an experimental feature and might change at any time(?:\n|$)/;

/** The parts of a Sentry event read here. Spelled out so this file, which browsers load, imports no Sentry. */
interface ReportedEvent {
  platform?: string;
  message?: string;
  exception?: { values?: { value?: string; mechanism?: { type?: string } }[] };
}

/** True for Node's start-up loader notice, which is not sent: see above. */
export function isStartUpNotice(event: ReportedEvent): boolean {
  const first = event.exception?.values?.[0];
  if (event.platform !== 'node' || first?.mechanism?.type !== 'auto.core.capture_console') return false;
  return [event.message, first.value].some((text) => text !== undefined && LOADER_NOTICE.test(text));
}
