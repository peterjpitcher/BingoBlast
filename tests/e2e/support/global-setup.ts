// Runs once before the tests: checks the local database is up, makes the test
// admin and a second host, and builds the pretend night. It never touches
// anything that is not the local stack (`loadStack` refuses any other address).
import { randomBytes } from 'node:crypto'
import { ADMIN_EMAIL, ensureUser, HOST_EMAIL, seedNight } from './db'
import { loadStack } from './stack'

export default async function globalSetup(): Promise<void> {
  loadStack()
  // One password, made fresh each run, for both test accounts: nothing is stored.
  const password = randomBytes(12).toString('hex')
  const adminId = await ensureUser(ADMIN_EMAIL, 'admin', password)
  await ensureUser(HOST_EMAIL, 'host', password)
  process.env.E2E_ADMIN_PASSWORD = password
  await seedNight(adminId)
}
