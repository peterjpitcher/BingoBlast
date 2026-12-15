// Slice 5, "Done when": what the host is told when something goes wrong.
//   5a: a claim finished on another device, or a takeover, closes the claim with a notice;
//       the device that finished it never sees that notice.
//   5b: a signed-out host is told to sign in, not to check the connection.
//   5c: winners that will not load say so, then show the right count.
//   5d: a phone that will not stay awake is told once.
// The two-device and one-device checks run folded (the claim in a sheet) and at
// 951x585 (the claim in the pane), and the fold stays at 475.5 with the new lines on screen.
import type { Page } from '@playwright/test'
import { test, expect } from './support/fixtures'
import { gameByNumber, giveControlToSecondHost, resumeFromElsewhere, setGame, state, type GameRef } from './support/db'
import {
  button,
  claimAndCheck,
  FOLD,
  FOLDED,
  lastCalled,
  measure,
  notCalled,
  openGame,
  OPENED,
  OPENED_KEYS,
  resize,
  startClaim,
  tap,
  verdict,
} from './support/host'

const FINISHED_ELSEWHERE = 'This claim was finished on another device.'
const TAKEN_OVER = 'Another host has taken over this game.'
const SIGNED_OUT = 'You have been signed out. The game is safe. Sign in to carry on.'
const NO_CONNECTION = 'Could not reach the server to call the next number.'
const WINNERS_FAILING = 'Winners could not be loaded. Retrying.'
const MAY_SLEEP = 'This phone may go to sleep. Tap the screen to keep it awake.'

/** A line of text the host can see. */
const line = (page: Page, text: string) => page.getByText(text, { exact: true }).locator('visible=true')

/** The claim on screen, in the sheet (folded) or the pane (opened). */
const claimShown = (page: Page) => page.getByText(/^Check claim · /).locator('visible=true')

/** The topmost dialog: the winner and post-win dialogs sit over the claim sheet when folded. */
const topDialog = (page: Page) => page.getByRole('dialog').last()

/** Every winners read from the page fails while this is routed. */
const winnersRead = (url: URL): boolean => url.pathname.endsWith('/rest/v1/winners')

/** The phone refuses to stay awake: for good, or until the screen is tapped. */
async function refuseWakeLock(page: Page, until: 'never' | 'tapped'): Promise<void> {
  await page.addInitScript((mode) => {
    let allowed = false
    if (mode === 'tapped') document.addEventListener('click', () => (allowed = true), { capture: true })
    const sentinel = {
      released: false,
      type: 'screen',
      onrelease: null,
      release: async () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
    }
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          if (!allowed) throw new DOMException('Wake Lock permission request denied', 'NotAllowedError')
          return sentinel
        },
      },
    })
  }, until)
}

/**
 * The notice must never come. Waits past a 3 second poll and a Realtime update,
 * checking all the while, so the check cannot pass just by looking too soon.
 */
async function expectNoNotice(page: Page, where: string): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await page.waitForTimeout(500)
    await expect(line(page, FINISHED_ELSEWHERE), `${where}: no "another device" notice`).toHaveCount(0)
  }
}

const SIZES = [
  { label: 'folded, the claim in a sheet', size: FOLDED.foldUp },
  { label: 'opened, the claim in the pane', size: OPENED.saf1 },
] as const

/** One way to finish a claim on a single device, and what the server looks like afterwards. */
interface Flow {
  name: string
  /** Line (0) or Two Lines (1) of the first game. */
  stage: 0 | 1
  run: (page: Page, g: GameRef) => Promise<void>
}

const ONE_DEVICE: Flow[] = [
  {
    name: 'record then Continue',
    stage: 0,
    run: async (page, g) => {
      await claimAndCheck(page, g, await lastCalled(g, 5))
      await topDialog(page).getByRole('button', { name: 'Confirm winner' }).click()
      await topDialog(page).getByRole('button', { name: /^Continue to/ }).click()
      await expect.poll(async () => (await state(g.id)).current_stage_index).toBe(1)
    },
  },
  {
    name: 'Continue and take a break',
    stage: 0,
    run: async (page, g) => {
      await claimAndCheck(page, g, await lastCalled(g, 5))
      await topDialog(page).getByRole('button', { name: 'Confirm winner' }).click()
      await topDialog(page).getByRole('button', { name: 'Continue and take a break' }).click()
      await expect.poll(async () => (await state(g.id)).on_break).toBe(true)
    },
  },
  {
    name: 'Cancel & resume',
    stage: 0,
    run: async (page, g) => {
      await startClaim(page, g)
      await tap(page, await lastCalled(g, 2))
      await button(page, 'Cancel & resume').click()
      await expect.poll(async () => (await state(g.id)).paused_for_validation).toBe(false)
    },
  },
  {
    name: 'Carry on calling',
    stage: 0,
    run: async (page, g) => {
      await claimAndCheck(page, g, [...(await lastCalled(g, 4)), (await notCalled(g))[0]])
      await expect(verdict(page)).toHaveText('Not a valid claim')
      await button(page, 'Carry on calling').click()
      await expect.poll(async () => (await state(g.id)).paused_for_validation).toBe(false)
    },
  },
  {
    name: 'reject as late',
    stage: 1,
    run: async (page, g) => {
      await claimAndCheck(page, g, (await lastCalled(g, 11)).slice(0, 10))
      await button(page, /No: reject as late/).click()
      await expect(verdict(page)).toHaveText('Too late')
    },
  },
  {
    name: 'undo and check again',
    stage: 1,
    run: async (page, g) => {
      await claimAndCheck(page, g, (await lastCalled(g, 11)).slice(0, 10))
      await button(page, /^Yes: undo \d+ and check again/).click()
      await expect.poll(async () => (await state(g.id)).numbers_called_count).toBe(37)
      await expect(topDialog(page).getByRole('button', { name: 'Confirm winner' })).toBeVisible()
    },
  },
  {
    name: 'skip the stage',
    stage: 0,
    run: async (page, g) => {
      await claimAndCheck(page, g, await lastCalled(g, 5))
      await topDialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
      await button(page, 'Skip stage, no winner').click()
      await topDialog(page).getByRole('button', { name: 'Skip the stage' }).click()
      await expect.poll(async () => (await state(g.id)).current_stage_index).toBe(1)
      expect((await state(g.id)).paused_for_validation).toBe(false)
    },
  },
  {
    name: 'Check another claimant',
    stage: 0,
    run: async (page, g) => {
      await claimAndCheck(page, g, await lastCalled(g, 5))
      const first = (await state(g.id)).claim_attempt_id
      await topDialog(page).getByRole('button', { name: 'Confirm winner' }).click()
      await topDialog(page).getByRole('button', { name: 'Check another claimant' }).click()
      await expect
        .poll(async () => {
          const id = (await state(g.id)).claim_attempt_id
          return id !== null && id !== first
        }, { message: 'a new attempt for the second claimant' })
        .toBe(true)
      await expect(claimShown(page)).toHaveCount(1)
    },
  },
]

for (const { label, size } of SIZES) {
  test.describe(`${label} (${size.join('x')})`, () => {
    for (const way of ['Carry on calling', 'Cancel & resume', 'record a winner then Continue'] as const) {
      test(`two devices: finishing the claim on A by ${way} closes it on B`, async ({ page, secondPage }) => {
        await setGame(1, 38, 0)
        const g = await gameByNumber(1)
        await openGame(page, g, size)
        await openGame(secondPage, g, size)
        const calls = await lastCalled(g, 5)
        await startClaim(page, g)
        await expect(claimShown(secondPage), 'Check claim on A opens it on B').toHaveCount(1, { timeout: 15_000 })

        if (way === 'Carry on calling') {
          await tap(page, [...calls.slice(0, 4), (await notCalled(g))[0]])
          await button(page, 'Check win').click()
          await expect(verdict(page)).toHaveText('Not a valid claim')
          await button(page, 'Carry on calling').click()
        } else if (way === 'Cancel & resume') {
          await button(page, 'Cancel & resume').click()
        } else {
          await tap(page, calls)
          await button(page, 'Check win').click()
          await topDialog(page).getByRole('button', { name: 'Confirm winner' }).click()
          await expect(topDialog(page).getByRole('button', { name: /^Continue to/ })).toBeVisible()
          // Recorded, but the game stays paused until Continue, so B keeps the claim.
          await expectNoNotice(secondPage, 'B, while the server still holds the claim')
          await expect(claimShown(secondPage), 'B keeps the claim while the server holds it').toHaveCount(1)
          await topDialog(page).getByRole('button', { name: /^Continue to/ }).click()
        }

        await expect.poll(async () => (await state(g.id)).paused_for_validation, { message: 'A has finished the claim' }).toBe(false)
        const finishedAt = Date.now()
        await expect(line(secondPage, FINISHED_ELSEWHERE), 'B is told').toBeVisible({ timeout: 10_000 })
        expect(Date.now() - finishedAt, 'B closed it within 10 seconds').toBeLessThan(10_000)
        await expect(claimShown(secondPage), 'the claim is closed on B').toHaveCount(0)
        await expect(secondPage.getByRole('dialog'), 'no claim, winner or post-win dialog left on B').toHaveCount(0)
        const winners = way === 'record a winner then Continue' ? 1 : 0
        await expect(button(secondPage, /Winners & prizes/), "B's winners count").toHaveText(`Winners & prizes (${winners})`)
        if (size[0] >= 800) expect((await measure(secondPage)).seam, 'the fold, with the notice on screen').toBeCloseTo(FOLD, 1)
        await expect(line(page, FINISHED_ELSEWHERE), 'A, which finished it, is not told').toHaveCount(0)

        // The next button press clears the notice.
        await button(secondPage, /Winners & prizes/).click()
        await expect(line(secondPage, FINISHED_ELSEWHERE)).toHaveCount(0)
      })
    }

    for (const flow of ONE_DEVICE) {
      test(`one device: ${flow.name} never shows the notice`, async ({ page }) => {
        await setGame(1, 38, flow.stage)
        const g = await gameByNumber(1)
        await openGame(page, g, size)
        await flow.run(page, g)
        await expectNoNotice(page, flow.name)
      })
    }

    test('control moved to another host mid-claim closes the claim and shows View only', async ({ page }) => {
      await setGame(1, 38, 1)
      const g = await gameByNumber(1)
      await openGame(page, g, size)
      await startClaim(page, g)
      await tap(page, await lastCalled(g, 3))
      await giveControlToSecondHost(g.id)
      await expect(line(page, TAKEN_OVER)).toBeVisible({ timeout: 15_000 })
      await expect(claimShown(page)).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(line(page, 'View only')).toBeVisible()
      expect((await state(g.id)).claim_attempt_id, 'the claim stays on the server for the host now in control').not.toBeNull()
      if (size[0] >= 800) expect((await measure(page)).seam, 'the fold, with the notice on screen').toBeCloseTo(FOLD, 1)
    })
  })
}

test('signed out: Next number says so with a link to sign in, and signing in brings back the same game', async ({ page, context, cookies }) => {
  await setGame(1, 38, 1)
  const g = await gameByNumber(1)
  await openGame(page, g, FOLDED.foldUp)
  const before = await state(g.id)
  const gamePath = `/host/${g.session_id}/${g.id}`

  // Straight after the cookies go, before failed polls can bring up the reconnecting banner.
  await context.clearCookies()
  await button(page, 'Next number').click()
  const alert = page.getByRole('alert').filter({ hasText: SIGNED_OUT })
  await expect(alert).toBeVisible()
  await expect(page.getByText(NO_CONNECTION)).toHaveCount(0)
  const link = alert.getByRole('link', { name: 'Sign in' })
  await expect(link).toHaveAttribute('href', `/login?next=${encodeURIComponent(gamePath)}`)
  expect((await state(g.id)).numbers_called_count, 'no ball was drawn').toBe(before.numbers_called_count)

  await link.click()
  await expect.poll(() => new URL(page.url()).pathname).toBe('/login')
  expect(new URL(page.url()).searchParams.get('next')).toBe(gamePath)

  // Signing in. The form sets secure cookies, which WebKit drops over plain
  // http, so the test signs in as global setup does and goes where `next` points.
  await context.addCookies(cookies)
  await page.goto(new URL(page.url()).searchParams.get('next')!)
  await page.locator('header h1').waitFor()
  await expect(button(page, 'Next number')).toBeEnabled()
  const after = await state(g.id)
  expect(after.called_numbers, 'the same game, with the same calls').toEqual(before.called_numbers)
  expect(after.claim_attempt_id).toBeNull()
  await button(page, 'Next number').click()
  await expect.poll(async () => (await state(g.id)).numbers_called_count, { message: 'calling carries on' }).toBe(before.numbers_called_count + 1)
})

test('network cut: Next number keeps the connection message, not the signed-out one', async ({ page, context }) => {
  await setGame(1, 38, 1)
  const g = await gameByNumber(1)
  await openGame(page, g, FOLDED.foldUp)
  await context.setOffline(true)
  try {
    await button(page, 'Next number').click()
    const alert = page.getByRole('alert').filter({ hasText: NO_CONNECTION })
    await expect(alert).toBeVisible()
    // Past the sign-in check, which must not swap it for the signed-out message.
    await page.waitForTimeout(5000)
    await expect(alert).toBeVisible()
    await expect(page.getByText(SIGNED_OUT)).toHaveCount(0)
  } finally {
    await context.setOffline(false)
  }
})

for (const { label, size } of SIZES) {
  test(`winners that will not load say so, then show the right count (${label})`, async ({ page }) => {
    await setGame(1, 38, 0)
    const g = await gameByNumber(1)
    await openGame(page, g, size)
    await claimAndCheck(page, g, await lastCalled(g, 5))
    await topDialog(page).getByRole('button', { name: 'Confirm winner' }).click()
    await topDialog(page).getByRole('button', { name: /stay paused/i }).click()
    await expect(button(page, /Winners & prizes/)).toHaveText('Winners & prizes (1)')

    await page.route(winnersRead, (route) => route.abort('failed'))
    await page.reload()
    await page.locator('header h1').waitFor()
    // Shown on the first failure: the reads turn off supabase-js's own
    // retries, which used to hold the line back for about 8 seconds.
    await expect(line(page, WINNERS_FAILING), 'shown at once').toBeVisible({ timeout: 4_000 })
    await expect(button(page, /Winners & prizes/), 'no count while it may be wrong').toHaveText('Winners & prizes')
    if (size[0] >= 800) expect((await measure(page)).seam, 'the fold, with the line on screen').toBeCloseTo(FOLD, 1)

    await page.unroute(winnersRead)
    // The next retry (2, 4, then 8 seconds apart) picks it up.
    await expect(line(page, WINNERS_FAILING)).toHaveCount(0, { timeout: 20_000 })
    await expect(button(page, /Winners & prizes/)).toHaveText('Winners & prizes (1)')
    await expect(button(page, /^Continue to/), 'the stage shows as won again').toBeVisible()
  })
}

test('a phone that will not stay awake is told, and tapping the screen clears it', async ({ page }) => {
  await refuseWakeLock(page, 'tapped')
  await setGame(1, 38, 1)
  const g = await gameByNumber(1)
  await openGame(page, g, OPENED.saf1)
  await expect(line(page, MAY_SLEEP)).toBeVisible()
  expect((await measure(page)).seam, 'the fold, with the line on screen').toBeCloseTo(FOLD, 1)
  await resize(page, FOLDED.foldUp)
  await expect(line(page, MAY_SLEEP)).toBeVisible()
  await page.locator('header h1').click()
  await expect(line(page, MAY_SLEEP)).toHaveCount(0)
})

test('the fold stays at 475.5 with every new line on screen at once', async ({ page }) => {
  await refuseWakeLock(page, 'never')
  await setGame(1, 38, 1)
  const g = await gameByNumber(1)
  await openGame(page, g, OPENED.saf1)
  await startClaim(page, g)
  await page.route(winnersRead, (route) => route.abort('failed'))
  // Another device ends the claim; closing it re-reads the winners, which now fail.
  await resumeFromElsewhere(g.id)
  await expect(line(page, FINISHED_ELSEWHERE)).toBeVisible({ timeout: 15_000 })
  await expect(line(page, WINNERS_FAILING)).toBeVisible()
  await expect(line(page, MAY_SLEEP)).toBeVisible()
  const soft = expect.configure({ soft: true })
  for (const key of OPENED_KEYS) {
    await resize(page, OPENED[key])
    const m = await measure(page)
    const where = `${OPENED[key].join('x')} (${key})`
    soft(m.seam, `${where}: the fold`).toBeCloseTo(FOLD, 1)
    soft(m.page, `${where}: the page itself does not scroll (the control pane may)`).toBeLessThanOrEqual(0)
    for (const text of [FINISHED_ELSEWHERE, WINNERS_FAILING, MAY_SLEEP]) {
      soft(await line(page, text).count(), `${where}: "${text}" is on screen`).toBe(1)
    }
  }
  await page.unroute(winnersRead)
})
