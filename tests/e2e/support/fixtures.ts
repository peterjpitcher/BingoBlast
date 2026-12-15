// The test object every spec uses: a signed-in browser, and a check that the
// page never threw an uncaught error.
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test'
import { authCookies, type BrowserCookie } from './auth'

/**
 * Every test phone holds the screen wake lock, as a real one does once tapped.
 * Headless Chromium refuses it outright, which would put slice 5d's "This phone
 * may go to sleep" line on every screen it draws; WebKit grants it already, so
 * nothing changes there. The wake lock test replaces this with a refusal.
 */
export async function holdWakeLock(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const sentinel = {
      released: false,
      type: 'screen',
      onrelease: null,
      release: async () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
    }
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => sentinel } })
  })
}

/** Collects a page's uncaught errors, for the check at the end of a test. */
function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)))
  return errors
}

export const test = base.extend<{ secondPage: Page }, { cookies: BrowserCookie[] }>({
  // One sign-in per run, not per test.
  cookies: [
    async ({}, provide) => {
      await provide(await authCookies())
    },
    { scope: 'worker' },
  ],
  context: async ({ context, cookies }, provide) => {
    await context.addCookies(cookies)
    await holdWakeLock(context)
    await provide(context)
  },
  page: async ({ page }, provide) => {
    const errors = watchErrors(page)
    await provide(page)
    expect(errors, 'the page threw an uncaught error').toEqual([])
  },
  // A second device signed in as the same person: its own browser context, so
  // its own cookies, storage and connection, as a phone beside a laptop.
  secondPage: async ({ browser, cookies }, provide, testInfo) => {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 951, height: 585 },
      deviceScaleFactor: 1,
      hasTouch: true,
    })
    await context.addCookies(cookies)
    await holdWakeLock(context)
    const page = await context.newPage()
    const errors = watchErrors(page)
    await provide(page)
    await context.close()
    expect(errors, 'the second device threw an uncaught error').toEqual([])
  },
})

export { expect }
