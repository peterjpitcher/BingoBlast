// The pretend night, and the game-state set-up every test starts from.
// Everything goes through the service role into the local stack only.
import { createHash } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { loadStack } from './stack'

export const ADMIN_EMAIL = 'admin@bingo.test'
/** A second member of staff, a host, who takes control of a game in the takeover test. */
export const HOST_EMAIL = 'host@bingo.test'

let client: SupabaseClient | null = null
export function svc(): SupabaseClient {
  if (!client) {
    const s = loadStack()
    client = createClient(s.apiUrl, s.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  }
  return client
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  if (res.data === null) throw new Error(`${what}: nothing came back`)
  return res.data as NonNullable<T>
}

/** For writes that return nothing: only an error matters. */
function done(res: { error: { message: string } | null }, what: string): void {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
}

/** A test account's auth row, or undefined before global setup has made it. */
export async function findUser(email: string): Promise<{ id: string } | undefined> {
  const { data, error } = await svc().auth.admin.listUsers({ perPage: 200 })
  if (error) throw new Error(`list users: ${error.message}`)
  return data.users.find((u) => u.email === email)
}

/** The test admin's auth row, or undefined before global setup has made it. */
export function findAdmin(): Promise<{ id: string } | undefined> {
  return findUser(ADMIN_EMAIL)
}

/**
 * Makes a test account, or resets the password of one that exists, and gives
 * it `role`. Local stack only. Returns its id.
 */
export async function ensureUser(email: string, role: 'admin' | 'host', password: string): Promise<string> {
  const db = svc()
  const existing = await findUser(email)
  let id = existing?.id
  if (existing) {
    const { error } = await db.auth.admin.updateUserById(existing.id, { password })
    if (error) throw new Error(`update ${email}: ${error.message}`)
  } else {
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true })
    if (error || !data.user) throw new Error(`make ${email}: ${error?.message}`)
    id = data.user.id
  }
  const { data: updated, error: roleError } = await db.from('profiles').update({ role }).eq('id', id!).select('id')
  if (roleError || !updated?.length) throw new Error(`make ${email} a ${role}: ${roleError?.message ?? 'no profile row'}`)
  return id!
}

/**
 * Hands control of a game to the second host, as their Take control would:
 * the same write to the same two columns. The claim fields are left alone (the
 * guard on them refuses anything else), so the claim stays open on the server.
 */
export async function giveControlToSecondHost(gameId: string): Promise<void> {
  const host = await findUser(HOST_EMAIL)
  if (!host) throw new Error('The second host does not exist. Did global setup run?')
  must(
    await svc()
      .from('game_states')
      .update({ controlling_host_id: host.id, controller_last_seen_at: new Date().toISOString() })
      .eq('game_id', gameId)
      .select('game_id'),
    'give control to the second host',
  )
}

/** Ends a claim the way another device would: the server stops holding it (the guard clears its fields). */
export async function resumeFromElsewhere(gameId: string): Promise<void> {
  must(
    await svc().from('game_states').update({ paused_for_validation: false }).eq('game_id', gameId).select('game_id'),
    'resume the game from elsewhere',
  )
}

const NONE = '00000000-0000-0000-0000-000000000000'

export interface GameRef {
  id: string
  session_id: string
  game_index: number
  name: string
}

export interface ClaimRow {
  called_numbers: number[]
  numbers_called_count: number
  claim_numbers: number[] | null
  claim_attempt_id: string | null
  paused_for_validation: boolean
  current_stage_index: number
  on_break: boolean
  status: string
}

/** The pot starts every test at 60 calls and £200. */
async function resetPot(): Promise<string> {
  const db = svc()
  const pots = must(await db.from('snowball_pots').select('id'), 'read pots')
  if (pots.length === 0) {
    const row = must(
      await db
        .from('snowball_pots')
        .insert({ name: 'Test pot', base_max_calls: 48, base_jackpot_amount: 200, current_max_calls: 60, current_jackpot_amount: 200 })
        .select('id')
        .single(),
      'make the pot',
    )
    return row.id as string
  }
  done(await db.from('snowball_pot_history').delete().neq('id', NONE), 'clear pot history')
  must(
    await db
      .from('snowball_pots')
      .update({ current_max_calls: 60, current_jackpot_amount: 200 })
      .eq('id', pots[0].id)
      .select('id'),
    'reset the pot',
  )
  return pots[0].id as string
}

/**
 * Builds the pretend night from nothing: one `ready` session dated today and
 * four games. Safe to run again: it clears the lot first. Local stack only.
 */
export async function seedNight(adminId: string): Promise<void> {
  const db = svc()
  done(await db.from('winners').delete().neq('id', NONE), 'clear winners')
  done(await db.from('sessions').delete().neq('id', NONE), 'clear sessions')
  const potId = await resetPot()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  const session = must(
    await db.from('sessions').insert({ name: 'Pretend Bingo Night', status: 'ready', start_date: today }).select('id').single(),
    'make the session',
  )
  const games = [
    {
      game_index: 1,
      name: 'Stop And Run',
      type: 'standard',
      stage_sequence: ['Line', 'Two Lines', 'Full House'],
      background_colour: '#3b82f6',
      prizes: { Line: '£10', 'Two Lines': '£15', 'Full House': '£25 bar voucher' },
      notes: null,
    },
    {
      game_index: 2,
      name: 'Up To Tricks',
      type: 'standard',
      stage_sequence: ['Line', 'Two Lines', 'Full House'],
      background_colour: '#fde047',
      prizes: { Line: '£10', 'Two Lines': '£15', 'Full House': '4 Tickets to Music Bingo' },
      notes: 'Remind everybody about the raffle',
    },
    {
      game_index: 3,
      name: 'Stop And Run',
      type: 'snowball',
      stage_sequence: ['Full House'],
      background_colour: '#ffffff',
      prizes: { 'Full House': '£20' },
      notes: null,
      snowball_pot_id: potId,
    },
    {
      // After the snowball, so that game is not the last of the night: the last game offers no
      // "Take a break" after a win, because there is no next game to break into.
      game_index: 4,
      name: 'Last Dance',
      type: 'standard',
      stage_sequence: ['Line', 'Full House'],
      background_colour: '#ef4444',
      prizes: { Line: '£10', 'Full House': '£30' },
      notes: null,
    },
  ].map((g) => ({ ...g, session_id: session.id as string }))
  const made = must(await db.from('games').insert(games).select('id'), 'make the games')
  // A trigger may already have made each game's state row: only add the missing ones.
  done(await db.from('game_states').upsert(made.map((g) => ({ game_id: g.id })), { onConflict: 'game_id', ignoreDuplicates: true }), 'make game states')
  void adminId
}

export async function games(): Promise<GameRef[]> {
  return must(await svc().from('games').select('id,session_id,game_index,name').order('game_index'), 'read games') as GameRef[]
}

/** Which of the pretend games (1 standard, 2 long prize, 3 snowball, 4 the last one of the night). */
export async function gameByNumber(n: 1 | 2 | 3 | 4): Promise<GameRef> {
  const g = (await games())[n - 1]
  if (!g) throw new Error(`The pretend night has no game ${n}. Did global setup run?`)
  return g
}

/**
 * The order the balls come out: a fixed shuffle, the same on every run, so that a
 * picture taken today is the picture taken tomorrow. (The real game shuffles with a
 * strong random source on the server; these tests never go through that.)
 */
function shuffled(): number[] {
  const md5 = (n: number): string => createHash('md5').update(`${n}b`).digest('hex')
  return Array.from({ length: 90 }, (_, i) => i + 1).sort((a, b) => (md5(a) < md5(b) ? -1 : 1))
}

/**
 * Puts game `n` into mid-calling: `called` balls out of a fresh shuffle, on
 * stage `stage`, the signed-in admin in control. Clears every winner, resets the
 * pot, completes the games before it and resets the games after it, so nothing
 * from an earlier test is left.
 */
export async function setGame(n: 1 | 2 | 3 | 4, called: number, stage: number): Promise<GameRef> {
  const db = svc()
  const all = await games()
  const target = all[n - 1]
  const admin = await findAdmin()
  if (!admin) throw new Error('The test admin does not exist. Did global setup run?')
  done(await db.from('winners').delete().neq('id', NONE), 'clear winners')
  await resetPot()
  // Games before this one are done, as on a real night; games after it have not begun.
  const before = all.filter((g) => g.game_index < target.game_index).map((g) => g.id)
  const after = all.filter((g) => g.game_index > target.game_index).map((g) => g.id)
  if (before.length) {
    must(
      await db
        .from('game_states')
        .update({ status: 'completed', paused_for_validation: false, on_break: false, ended_at: new Date().toISOString() })
        .in('game_id', before)
        .select('game_id'),
      'complete the earlier games',
    )
  }
  if (after.length) {
    must(
      await db
        .from('game_states')
        .update({
          status: 'not_started',
          paused_for_validation: false,
          on_break: false,
          current_stage_index: 0,
          number_sequence: null,
          called_numbers: [],
          numbers_called_count: 0,
          started_at: null,
          ended_at: null,
          last_call_at: null,
          controlling_host_id: null,
          controller_last_seen_at: null,
        })
        .in('game_id', after)
        .select('game_id'),
      'reset the later games',
    )
  }
  must(await db.from('sessions').update({ status: 'running', active_game_id: target.id }).eq('id', target.session_id).select('id'), 'activate the session')
  const sequence = shuffled()
  const now = new Date().toISOString()
  must(
    await db
      .from('game_states')
      .update({
        status: 'in_progress',
        ended_at: null,
        paused_for_validation: false,
        on_break: false,
        current_stage_index: stage,
        number_sequence: sequence,
        called_numbers: sequence.slice(0, called),
        numbers_called_count: called,
        controlling_host_id: admin.id,
        controller_last_seen_at: now,
        last_call_at: now,
      })
      .eq('game_id', target.id)
      .select('game_id'),
    'set the game',
  )
  return target
}

export async function state(gameId: string): Promise<ClaimRow> {
  return must(
    await svc()
      .from('game_states')
      .select('called_numbers,numbers_called_count,claim_numbers,claim_attempt_id,paused_for_validation,current_stage_index,on_break,status')
      .eq('game_id', gameId)
      .single(),
    'read the game state',
  ) as ClaimRow
}

export async function winnerRows(gameId: string): Promise<Array<Record<string, unknown>>> {
  return must(
    await svc()
      .from('winners')
      .select('stage,prize_description,client_request_id,is_snowball_jackpot,jackpot_share_pence,call_count_at_win,is_snowball_eligible,prize_share_pence,is_void')
      .eq('game_id', gameId),
    'read winners',
  ) as Array<Record<string, unknown>>
}
