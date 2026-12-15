// Signs the pretend admin in without the form (the app's own sign-in sets secure
// cookies, which a browser drops over plain http) and hands back the cookies.
import { createServerClient } from '@supabase/ssr'
import { ADMIN_EMAIL } from './db'
import { baseUrl, loadStack } from './stack'

export interface BrowserCookie {
  name: string
  value: string
  domain: string
  path: string
  httpOnly: boolean
  secure: boolean
  sameSite: 'Lax'
}

export async function authCookies(): Promise<BrowserCookie[]> {
  const stack = loadStack()
  const password = process.env.E2E_ADMIN_PASSWORD
  if (!password) throw new Error('E2E_ADMIN_PASSWORD is not set. Global setup creates the test admin and sets it.')
  const jar: Array<{ name: string; value: string }> = []
  const supabase = createServerClient(stack.apiUrl, stack.anonKey, {
    cookies: {
      getAll: () => [],
      setAll: (list) => {
        jar.push(...list)
      },
    },
  })
  const { error } = await supabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password })
  if (error) throw error
  // The session cookies are written a beat after the promise resolves.
  await new Promise((r) => setTimeout(r, 300))
  const domain = new URL(baseUrl()).hostname
  return jar
    .filter((c) => c.value)
    .map((c) => ({ name: c.name, value: c.value, domain, path: '/', httpOnly: false, secure: false, sameSite: 'Lax' as const }))
}
