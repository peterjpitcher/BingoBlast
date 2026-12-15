// Duplicating a session never reports success unless the session and every
// game were copied (admin tidy, slice 6). The Supabase client is a fake: no
// real database is touched.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { copySession } from './duplicate-session'

interface Answer {
  data: unknown
  error: unknown
}

interface Op {
  table: string
  op: 'select' | 'insert' | 'delete'
  values?: unknown
  filters: Array<[string, unknown]>
  selected?: string
}

const OK = (data: unknown): Answer => ({ data, error: null })
const FAIL = (message: string): Answer => ({ data: null, error: { message, code: 'XX000' } })

/** Answers keyed '<table>.<op>'; an op not listed here is a test mistake and throws. */
function fakeClient(answers: Record<string, Answer>): { client: SupabaseClient<Database>; ops: Op[] } {
  const ops: Op[] = []
  const client = {
    from(table: string) {
      const state: Op = { table, op: 'select', filters: [] }
      let started = false
      const answer = (): Promise<Answer> => {
        ops.push(state)
        const found = answers[`${table}.${state.op}`]
        if (!found) throw new Error(`Unexpected ${state.op} on ${table}`)
        return Promise.resolve(found)
      }
      const chain = {
        select(columns?: string) {
          if (!started) started = true
          state.selected = columns ?? '*'
          return chain
        },
        insert(values: unknown) {
          started = true
          state.op = 'insert'
          state.values = values
          return chain
        },
        delete() {
          started = true
          state.op = 'delete'
          return chain
        },
        eq(column: string, value: unknown) {
          state.filters.push([column, value])
          return chain
        },
        single() {
          return answer()
        },
        then(resolve: (value: Answer) => unknown, reject?: (reason: unknown) => unknown) {
          return answer().then(resolve, reject)
        },
      }
      return chain
    },
  } as unknown as SupabaseClient<Database>
  return { client, ops }
}

const ORIGINAL = {
  id: 'orig-1',
  name: 'Friday',
  notes: 'bring the big board',
  is_test_session: false,
  start_date: '2026-01-02',
  status: 'completed',
}
const NEW_SESSION = { ...ORIGINAL, id: 'new-1', name: 'Friday (Copy)', status: 'draft' }
const GAMES = [
  { id: 'g1', session_id: 'orig-1', game_index: 1, name: 'Game one', type: 'standard', stage_sequence: ['Line', 'Two Lines', 'Full House'], background_colour: '#ffffff', prizes: { Line: '£10' }, notes: null, snowball_pot_id: null },
  { id: 'g2', session_id: 'orig-1', game_index: 2, name: 'Game two', type: 'snowball', stage_sequence: ['Full House'], background_colour: '#000000', prizes: {}, notes: 'n', snowball_pot_id: 'pot-1' },
]
// 00:30 on 2 July in London, 1 July in UTC.
const NOW = new Date('2026-07-01T23:30:00Z')

function reporter(): { report: (scope: string, error: unknown) => void; scopes: string[] } {
  const scopes: string[] = []
  return { report: (scope) => { scopes.push(scope) }, scopes }
}

test('a clean copy makes the session and every game, dated today in London', async () => {
  const { client, ops } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': OK(GAMES),
    'sessions.insert': OK(NEW_SESSION),
    'games.insert': OK([{ id: 'n1' }, { id: 'n2' }]),
  })
  const { report, scopes } = reporter()
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report })

  assert.deepEqual(result, { success: true, redirectTo: '/admin' })
  assert.deepEqual(scopes, [])
  const sessionInsert = ops.find((o) => o.table === 'sessions' && o.op === 'insert')
  assert.ok(sessionInsert)
  assert.deepEqual(sessionInsert.values, {
    name: 'Friday (Copy)',
    start_date: '2026-07-02',
    notes: 'bring the big board',
    status: 'draft',
    is_test_session: false,
    created_by: 'user-1',
  })
  const gamesInsert = ops.find((o) => o.table === 'games' && o.op === 'insert')
  assert.ok(gamesInsert)
  assert.equal((gamesInsert.values as unknown[]).length, 2)
  assert.equal((gamesInsert.values as Array<{ session_id: string }>)[0].session_id, 'new-1')
  assert.equal(ops.some((o) => o.op === 'delete'), false)
})

test('a session with no games copies as a session with no games', async () => {
  const { client, ops } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': OK([]),
    'sessions.insert': OK(NEW_SESSION),
  })
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report: reporter().report })
  assert.equal(result.success, true)
  assert.equal(ops.some((o) => o.table === 'games' && o.op === 'insert'), false)
})

test('a failed read of the games makes nothing and says so', async () => {
  const { client, ops } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': FAIL('permission denied for table games'),
  })
  const { report, scopes } = reporter()
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report })

  assert.equal(result.success, false)
  assert.match((result as { error: string }).error, /nothing was duplicated/)
  assert.deepEqual(scopes, ['admin:duplicateSession:readGames'])
  assert.equal(ops.some((o) => o.op === 'insert' || o.op === 'delete'), false)
})

test('a games read that returns neither data nor error is a failure, not "no games"', async () => {
  const { client } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': { data: null, error: null },
  })
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report: reporter().report })
  assert.equal(result.success, false)
})

test('a failed games insert deletes the new session, proves it, and reports failure', async () => {
  const { client, ops } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': OK(GAMES),
    'sessions.insert': OK(NEW_SESSION),
    'games.insert': FAIL('permission denied for table games'),
    'sessions.delete': OK([{ id: 'new-1' }]),
  })
  const { report, scopes } = reporter()
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report })

  assert.equal(result.success, false)
  assert.match((result as { error: string }).error, /nothing was duplicated/)
  assert.deepEqual(scopes, ['admin:duplicateSession:copyGames'])
  const removal = ops.find((o) => o.op === 'delete')
  assert.ok(removal)
  assert.equal(removal.table, 'sessions')
  assert.deepEqual(removal.filters, [['id', 'new-1']])
  assert.equal(removal.selected, 'id', 'the delete must select the row back')
})

test('a games insert that returns fewer rows than it was given is a failure too', async () => {
  const { client } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': OK(GAMES),
    'sessions.insert': OK(NEW_SESSION),
    'games.insert': OK([{ id: 'n1' }]),
    'sessions.delete': OK([{ id: 'new-1' }]),
  })
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report: reporter().report })
  assert.equal(result.success, false)
})

test('if the clean-up delete fails, the error names the session left behind', async () => {
  const { client } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': OK(GAMES),
    'sessions.insert': OK(NEW_SESSION),
    'games.insert': FAIL('boom'),
    'sessions.delete': FAIL('boom again'),
  })
  const { report, scopes } = reporter()
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report })

  assert.equal(result.success, false)
  assert.match((result as { error: string }).error, /Friday \(Copy\)/)
  assert.match((result as { error: string }).error, /could not be removed/)
  assert.deepEqual(scopes, ['admin:duplicateSession:copyGames', 'admin:duplicateSession:undo'])
})

test('a clean-up delete that matches no row is not trusted', async () => {
  const { client } = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': OK(GAMES),
    'sessions.insert': OK(NEW_SESSION),
    'games.insert': FAIL('boom'),
    'sessions.delete': OK([]),
  })
  const result = await copySession(client, 'orig-1', 'user-1', { now: NOW, report: reporter().report })
  assert.equal(result.success, false)
  assert.match((result as { error: string }).error, /could not be removed/)
})

test('an unknown session and a failed session insert are refused before any game is touched', async () => {
  const missing = fakeClient({ 'sessions.select': FAIL('no rows') })
  assert.equal((await copySession(missing.client, 'nope', 'user-1', { report: reporter().report })).success, false)
  assert.equal(missing.ops.some((o) => o.table === 'games'), false)

  const noInsert = fakeClient({
    'sessions.select': OK(ORIGINAL),
    'games.select': OK(GAMES),
    'sessions.insert': FAIL('insert failed'),
  })
  const result = await copySession(noInsert.client, 'orig-1', 'user-1', { now: NOW, report: reporter().report })
  assert.deepEqual(result, { success: false, error: 'insert failed' })
  assert.equal(noInsert.ops.some((o) => o.table === 'games' && o.op === 'insert'), false)
})
