// The session form's date (admin tidy, slice 6). `npm test` runs this in
// Europe/London and `npm run test:utc` in UTC: the date must come out the same
// in both, because the serverless runtime is UTC and the business is London.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isRealIsoDate, readSessionForm } from './session-form'

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

// 00:30 on 2 July in London, but still 1 July in UTC.
const JUST_AFTER_LONDON_MIDNIGHT_IN_SUMMER = new Date('2026-07-01T23:30:00Z')
// 23:30 on 1 July in London, and 1 July in UTC.
const JUST_BEFORE_LONDON_MIDNIGHT_IN_SUMMER = new Date('2026-07-01T22:30:00Z')
// Winter: London and UTC agree.
const JUST_AFTER_LONDON_MIDNIGHT_IN_WINTER = new Date('2026-12-15T00:30:00Z')

test('creating without a date field dates the session today in London, not the UTC day', () => {
  const result = readSessionForm(form({ name: 'Friday' }), 'create', JUST_AFTER_LONDON_MIDNIGHT_IN_SUMMER)
  assert.ok(result.ok)
  assert.equal(result.values.start_date, '2026-07-02')
})

test('the default is the same day either side of London midnight in summer, and in winter', () => {
  const before = readSessionForm(form({ name: 'Friday' }), 'create', JUST_BEFORE_LONDON_MIDNIGHT_IN_SUMMER)
  const winter = readSessionForm(form({ name: 'Friday' }), 'create', JUST_AFTER_LONDON_MIDNIGHT_IN_WINTER)
  assert.ok(before.ok && winter.ok)
  assert.equal(before.values.start_date, '2026-07-01')
  assert.equal(winter.values.start_date, '2026-12-15')
})

test('a date from the form is kept exactly, including one in the future', () => {
  const result = readSessionForm(
    form({ name: 'Friday', start_date: '2027-01-08' }),
    'create',
    JUST_AFTER_LONDON_MIDNIGHT_IN_SUMMER
  )
  assert.ok(result.ok)
  assert.equal(result.values.start_date, '2027-01-08')
})

test('editing keeps a date from the form, and leaves the date alone when none is sent', () => {
  const sent = readSessionForm(form({ name: 'Friday', start_date: '2026-12-25' }), 'edit')
  const absent = readSessionForm(form({ name: 'Friday' }), 'edit')
  assert.ok(sent.ok && absent.ok)
  assert.equal(sent.values.start_date, '2026-12-25')
  assert.equal('start_date' in absent.values, false)
})

test('a date that is sent empty or not real is refused, creating or editing', () => {
  for (const mode of ['create', 'edit'] as const) {
    for (const bad of ['', '   ', '2026-02-30', '2026-13-01', '26-01-01', '01/02/2026', 'tomorrow']) {
      const result = readSessionForm(form({ name: 'Friday', start_date: bad }), mode)
      assert.equal(result.ok, false, `${mode}: ${JSON.stringify(bad)} should be refused`)
    }
  }
})

test('the name is still required and the rest of the form is read as before', () => {
  assert.deepEqual(readSessionForm(form({ name: '  ' }), 'create'), { ok: false, error: 'Session name is required' })
  const result = readSessionForm(
    form({ name: ' Friday ', notes: '  bring the big board  ', is_test_session: 'on', start_date: '2026-12-18' }),
    'create'
  )
  assert.deepEqual(result, {
    ok: true,
    values: { name: 'Friday', notes: 'bring the big board', is_test_session: true, start_date: '2026-12-18' },
  })
  const plain = readSessionForm(form({ name: 'Friday', start_date: '2026-12-18' }), 'create')
  assert.ok(plain.ok)
  assert.equal(plain.values.notes, null)
  assert.equal(plain.values.is_test_session, false)
})

test('isRealIsoDate accepts leap days only in leap years', () => {
  assert.equal(isRealIsoDate('2028-02-29'), true)
  assert.equal(isRealIsoDate('2027-02-29'), false)
  assert.equal(isRealIsoDate('2026-12-31'), true)
})
