// The test object every spec uses: a signed-in browser, and a check that the
// page never threw an uncaught error.
import { test as base, expect } from '@playwright/test'
import { authCookies, type BrowserCookie } from './auth'

export const test = base.extend<object, { cookies: BrowserCookie[] }>({
  // One sign-in per run, not per test.
  cookies: [
    async ({}, provide) => {
      await provide(await authCookies())
    },
    { scope: 'worker' },
  ],
  context: async ({ context, cookies }, provide) => {
    await context.addCookies(cookies)
    await provide(context)
  },
  page: async ({ page }, provide) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)))
    await provide(page)
    expect(errors, 'the page threw an uncaught error').toEqual([])
  },
})

export { expect }
