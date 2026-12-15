// Where the throwaway local database is, read from the Supabase CLI at run time.
// No key is committed: `supabase status` prints the stack's own (public, local
// only) keys. Every e2e process reads them through here.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const STACK_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../stack')

/** The app is served here. Nothing else on this Mac should be, so check before changing it. */
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3162)

export interface StackEnv {
  apiUrl: string
  anonKey: string
  serviceRoleKey: string
}

const START_HINT = [
  'The local test database is not running.',
  'Start it once with:  bash tests/e2e/stack/stack.sh start',
  'Stop it afterwards with:  bash tests/e2e/stack/stack.sh stop',
  'See tests/e2e/README.md.',
].join('\n')

/** Reads the running stack's address and keys, and refuses anything that is not on this machine. */
export function loadStack(): StackEnv {
  const cached = process.env.E2E_STACK_JSON
  if (cached) return JSON.parse(cached) as StackEnv
  const out = spawnSync('supabase', ['status', '--workdir', STACK_DIR, '-o', 'env'], { encoding: 'utf8', timeout: 60_000 })
  if (out.error || out.status !== 0) throw new Error(`${START_HINT}\n\n${out.error?.message ?? out.stderr}`)
  const env = Object.fromEntries(
    out.stdout
      .split('\n')
      .map((l) => /^([A-Z_]+)="?(.*?)"?$/.exec(l.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => [m[1], m[2]]),
  )
  const apiUrl = env.API_URL
  if (!apiUrl || !env.ANON_KEY || !env.SERVICE_ROLE_KEY) throw new Error(`${START_HINT}\n\nThe stack did not report its keys.`)
  // These tests delete winners and reset games. They must never meet a real project.
  if (!/^http:\/\/(127\.0\.0\.1|localhost):623\d\d$/.test(apiUrl)) {
    throw new Error(`Refusing to run: ${apiUrl} is not the local test stack (http://127.0.0.1:623xx).`)
  }
  const stack: StackEnv = { apiUrl, anonKey: env.ANON_KEY, serviceRoleKey: env.SERVICE_ROLE_KEY }
  process.env.E2E_STACK_JSON = JSON.stringify(stack)
  return stack
}

/** Where the browser goes. `E2E_BASE_URL` points the same tests at a server already running (the baseline build). */
export function baseUrl(): string {
  return process.env.E2E_BASE_URL ?? `http://localhost:${E2E_PORT}`
}
