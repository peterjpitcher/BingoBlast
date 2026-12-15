// Copying a session and its games (admin tidy, slice 6).
//
// This used to ignore a failed read of the original's games (`const { data:
// games }`), so a session could be duplicated with no games and still report
// success. Now the games are read before anything is created, the games insert
// is proved by reading back the rows it made, and if the games do not copy the
// new session is deleted again, and that delete is proved the same way. If even
// that fails the error names what is left behind. It never reports success
// unless the session and every game are there.
//
// It lives outside actions.ts because a 'use server' file may only export
// server actions, and because it can be tested here with a fake client.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getTodayIsoDateInLondon } from '@/lib/dates'
import { reportError } from '@/lib/report-error'
import type { Database } from '@/types/database'
import type { ActionResult } from '@/types/actions'

type SessionRow = Database['public']['Tables']['sessions']['Row']
type SessionInsert = Database['public']['Tables']['sessions']['Insert']
type GameRow = Database['public']['Tables']['games']['Row']
type GameInsert = Database['public']['Tables']['games']['Insert']

export interface CopySessionOptions {
  /** For tests: the clock the copy is dated by. */
  now?: Date
  /** For tests: where a technical failure goes. Defaults to the app's error reporter. */
  report?: (scope: string, error: unknown) => void | Promise<void>
}

const defaultReport = (scope: string, error: unknown): Promise<void> => reportError({ scope }, error)

/**
 * Creates "<name> (Copy)" as a draft, dated today in London, with a copy of
 * every game. `userId` is recorded as its creator.
 */
export async function copySession(
  supabase: SupabaseClient<Database>,
  sessionId: string,
  userId: string,
  { now = new Date(), report = defaultReport }: CopySessionOptions = {}
): Promise<ActionResult> {
  // 1. The original session.
  const { data: originalSession, error: sessionError } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', sessionId)
    .single<SessionRow>()

  if (sessionError || !originalSession) {
    return { success: false, error: 'Session not found' }
  }

  // 2. Its games, before anything is created: if this read fails, nothing has
  // been made yet, so nothing needs undoing. No games is a real answer (a new
  // session with none); a failed read is not the same thing.
  const { data: games, error: gamesReadError } = await supabase
    .from('games')
    .select('*')
    .eq('session_id', sessionId)

  if (gamesReadError || !games) {
    await report('admin:duplicateSession:readGames', gamesReadError ?? new Error('Games read returned no data and no error'))
    return { success: false, error: 'Could not read the games to copy, so nothing was duplicated. Try again.' }
  }

  // 3. The new session.
  const { data: newSessionData, error: createError } = await supabase
    .from('sessions')
    .insert({
      name: `${originalSession.name} (Copy)`,
      // London's today, not UTC's: a copy made after midnight BST used to be
      // dated the previous day.
      start_date: getTodayIsoDateInLondon(now),
      notes: originalSession.notes,
      status: 'draft',
      is_test_session: originalSession.is_test_session,
      created_by: userId,
    } satisfies SessionInsert)
    .select()
    .single()

  const newSession = newSessionData as SessionRow | null

  if (createError || !newSession) {
    return { success: false, error: createError?.message ?? 'Session not created' }
  }

  // 4. Its games, proved by the rows that come back.
  if (games.length > 0) {
    const newGames: GameInsert[] = games.map((g: GameRow) => ({
      session_id: newSession.id,
      game_index: g.game_index,
      name: g.name,
      type: g.type,
      stage_sequence: g.stage_sequence,
      background_colour: g.background_colour,
      prizes: g.prizes,
      notes: g.notes,
      snowball_pot_id: g.snowball_pot_id,
    }))

    const { data: inserted, error: gamesInsertError } = await supabase
      .from('games')
      .insert(newGames)
      .select('id')

    const copied = !gamesInsertError && Array.isArray(inserted) && inserted.length === games.length
    if (!copied) {
      await report(
        'admin:duplicateSession:copyGames',
        gamesInsertError ?? new Error(`Copied ${Array.isArray(inserted) ? inserted.length : 0} of ${games.length} games`)
      )
      return undoHalfMadeSession(supabase, newSession, report)
    }
  }

  return { success: true, redirectTo: '/admin' }
}

/**
 * Deletes the session that was just made, because its games did not copy, and
 * proves the delete by selecting the row back. Always returns a failure: the
 * wording says whether the copy was cleanly undone or is still there.
 */
async function undoHalfMadeSession(
  supabase: SupabaseClient<Database>,
  newSession: SessionRow,
  report: NonNullable<CopySessionOptions['report']>
): Promise<ActionResult> {
  const { data: removed, error: removeError } = await supabase
    .from('sessions')
    .delete()
    .eq('id', newSession.id)
    .select('id')

  if (!removeError && Array.isArray(removed) && removed.length === 1) {
    return { success: false, error: 'The games could not be copied, so nothing was duplicated. Try again.' }
  }

  await report('admin:duplicateSession:undo', removeError ?? new Error('Delete of the half-made session matched no row'))
  return {
    success: false,
    error: `The games could not be copied, and the new session "${newSession.name}" could not be removed. Delete it by hand before trying again.`,
  }
}
