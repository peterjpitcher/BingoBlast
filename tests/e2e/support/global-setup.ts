// Runs once before the tests: checks the local database is up, makes the test
// admin, and builds the pretend night. It never touches anything that is not the
// local stack (`loadStack` refuses any other address).
import { randomBytes } from 'node:crypto'
import { ADMIN_EMAIL, findAdmin, seedNight, svc } from './db'
import { loadStack } from './stack'

export default async function globalSetup(): Promise<void> {
  loadStack()
  const db = svc()
  const password = randomBytes(12).toString('hex')
  const existing = await findAdmin()
  let id = existing?.id
  if (existing) {
    const { error } = await db.auth.admin.updateUserById(existing.id, { password })
    if (error) throw new Error(`update the test admin: ${error.message}`)
  } else {
    const { data, error } = await db.auth.admin.createUser({ email: ADMIN_EMAIL, password, email_confirm: true })
    if (error || !data.user) throw new Error(`make the test admin: ${error?.message}`)
    id = data.user.id
  }
  const { data: updated, error: roleError } = await db.from('profiles').update({ role: 'admin' }).eq('id', id!).select('id')
  if (roleError || !updated?.length) throw new Error(`make the test admin an admin: ${roleError?.message ?? 'no profile row'}`)
  process.env.E2E_ADMIN_PASSWORD = password
  await seedNight(id!)
}
