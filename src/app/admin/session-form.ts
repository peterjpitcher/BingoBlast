// What the create and edit session forms send, read once and checked in one
// place so both actions agree on the date.
//
// The date is the one that decides when a ready session starts showing on the
// pub TVs and the guests' phones (a ready session dated in the future waits for
// its day, see src/lib/session-resolution.ts). The column used to be left to
// default to the day the row was made, so a night set up early counted as
// tonight. It is written as the plain 'YYYY-MM-DD' the form sends and never
// passed through a Date, so no time zone can move it by a day.
import { getTodayIsoDateInLondon } from '@/lib/dates'

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** True for a real calendar day written 'YYYY-MM-DD' (so not '2026-02-30'). */
export function isRealIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

export interface SessionFormValues {
  name: string
  notes: string | null
  is_test_session: boolean
  /** Always set when creating. When editing, only set if the form sent a date. */
  start_date?: string
}

export type SessionFormResult =
  | { ok: true; values: SessionFormValues }
  | { ok: false; error: string }

/**
 * Reads the session form.
 *
 * - Creating: a missing date field falls back to today in London (the form
 *   itself defaults to it), so a session is never dated by the database's UTC
 *   day. A date that is sent must be real.
 * - Editing: a missing date field leaves the date alone. A date that is sent
 *   must be real.
 * - A date field that is sent empty is refused in both: the form marks it
 *   required, so an empty one means something is wrong, not "use a default".
 */
export function readSessionForm(
  formData: FormData,
  mode: 'create' | 'edit',
  now: Date = new Date()
): SessionFormResult {
  const name = ((formData.get('name') as string) || '').trim()
  if (!name) return { ok: false, error: 'Session name is required' }

  const notes = (((formData.get('notes') as string) || '').trim()) || null
  const is_test_session = formData.get('is_test_session') === 'on'
  const values: SessionFormValues = { name, notes, is_test_session }

  const rawDate = formData.get('start_date')
  if (rawDate === null) {
    if (mode === 'create') values.start_date = getTodayIsoDateInLondon(now)
    return { ok: true, values }
  }

  const date = typeof rawDate === 'string' ? rawDate.trim() : ''
  if (!date) return { ok: false, error: 'Session date is required' }
  if (!isRealIsoDate(date)) return { ok: false, error: 'Enter the session date as a real date' }
  values.start_date = date
  return { ok: true, values }
}
