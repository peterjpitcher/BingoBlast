// Slice 3, "Done when": folding, opening and turning the phone in the middle of a
// claim loses nothing; a reload brings the claim back; a tie and "undo and check
// again" work in the pane; and every dialog stays clear of the fold.
import { test, expect } from './support/fixtures'
import { gameByNumber, setGame, state, winnerRows } from './support/db'
import {
  button,
  claimAndCheck,
  claimPane,
  dialogBox,
  FOLD,
  FOLDED,
  lastCalled,
  openGame,
  OPENED,
  resize,
  startClaim,
  tap,
  tapped,
  sorted,
  verdict,
} from './support/host'

test('a claim carried across every fold keeps every number and one attempt id', async ({ page, context }) => {
  await setGame(1, 38, 0)
  const g = await gameByNumber(1)
  await openGame(page, g, OPENED.saf1)

  // Anything that survives only until a reload would be gone at the end.
  await page.evaluate(() => {
    ;(window as unknown as { __kept: string }).__kept = 'same page'
  })
  let navigations = 0
  page.on('framenavigated', () => (navigations += 1))

  const tv = await context.newPage()
  await tv.setViewportSize({ width: 1280, height: 720 })
  await tv.goto(`/display/${g.session_id}`)
  await page.bringToFront()

  const calls = await lastCalled(g, 5)
  const id = await startClaim(page, g)
  const same = async (taps: number[], where: string): Promise<void> => {
    await expect.poll(async () => (await state(g.id)).claim_numbers, { message: `${where}: the server has the taps` }).toEqual(taps)
    expect((await state(g.id)).claim_attempt_id, `${where}: one attempt id`).toBe(id)
    expect(await tapped(page), `${where}: what the screen shows`).toEqual(sorted(taps))
  }

  await tap(page, calls.slice(0, 2))
  await same(calls.slice(0, 2), 'opened sideways')
  expect(await page.getByRole('dialog').count(), 'opened, the claim is in the pane, not a sheet').toBe(0)

  await resize(page, FOLDED.foldUp)
  await expect(page.getByRole('dialog')).toBeVisible()
  await same(calls.slice(0, 2), 'folded: the sheet shows the same two')
  await tap(page, [calls[2]])
  await same(calls.slice(0, 3), 'folded upright')

  await resize(page, FOLDED.foldSide)
  await same(calls.slice(0, 3), 'folded sideways')

  await resize(page, OPENED.up1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await same(calls.slice(0, 3), 'opened upright')
  await tap(page, [calls[3]])
  await same(calls.slice(0, 4), 'opened upright, tapped one')

  await resize(page, OPENED.home)
  await same(calls.slice(0, 4), 'from the icon, sideways')
  await tap(page, [calls[4]])
  await same(calls, 'from the icon, tapped the last')

  // The TV page shows the same five, in the order they were tapped.
  const onTv = tv.getByLabel('Claimed numbers, in the order the caller read them')
  await expect
    .poll(async () => ((await onTv.innerText()).match(/\d+/g) ?? []).map(Number), { timeout: 30_000, message: 'the TV shows the claim' })
    .toEqual(calls)

  await button(page, 'Check win').click()
  await expect(verdict(page)).toHaveText('Valid claim')
  expect((await state(g.id)).claim_attempt_id, 'still one attempt id after Check win').toBe(id)
  expect(navigations, 'the page never reloaded').toBe(0)
  expect(await page.evaluate(() => (window as unknown as { __kept?: string }).__kept)).toBe('same page')
})

test('a reload in the middle of a claim brings it back in the pane', async ({ page }) => {
  await setGame(1, 38, 1)
  const g = await gameByNumber(1)
  await openGame(page, g, OPENED.saf2)
  const id = await startClaim(page, g)
  const taps = await lastCalled(g, 3)
  await tap(page, taps)
  await expect.poll(async () => (await state(g.id)).claim_numbers).toEqual(taps)
  await page.reload()
  await page.locator('header h1').waitFor()
  await expect(claimPane(page)).toBeVisible()
  await expect.poll(() => tapped(page)).toEqual(sorted(taps))
  expect((await state(g.id)).claim_attempt_id).toBe(id)
})

for (const size of ['saf2', 'up2'] as const) {
  test(`a tie: Check another claimant works in the pane (${OPENED[size].join('x')})`, async ({ page }) => {
    await setGame(1, 38, 0)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED[size])
    const calls = await lastCalled(g, 9)
    const first = await startClaim(page, g)
    await tap(page, calls.slice(-5))
    await button(page, 'Check win').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm winner' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Check another claimant' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(claimPane(page)).toBeVisible()
    await expect(page.getByRole('heading', { name: /Tap the numbers as they are read out/ })).toBeVisible()
    await expect
      .poll(async () => {
        const id = (await state(g.id)).claim_attempt_id
        return id !== null && id !== first
      }, { message: 'a tie is its own attempt' })
      .toBe(true)
    // Four older balls and the last one: a second, different, valid line.
    await tap(page, [...calls.slice(0, 4), calls[8]])
    await button(page, 'Check win').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm winner' }).click()
    await expect.poll(async () => (await winnerRows(g.id)).length).toBe(2)
    const winners = await winnerRows(g.id)
    expect(new Set(winners.map((w) => w.client_request_id)).size, 'two winners, two attempts').toBe(2)
    expect(winners.map((w) => w.stage)).toEqual(['Line', 'Line'])
    expect((await state(g.id)).current_stage_index).toBe(0)
  })

  test(`"Yes: undo and check again" works in the pane (${OPENED[size].join('x')})`, async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED[size])
    await claimAndCheck(page, g, (await lastCalled(g, 11)).slice(0, 10))
    await expect(verdict(page)).toHaveText('The last number is not in this claim')
    await button(page, /^Yes: undo \d+ and check again/).click()
    await expect.poll(async () => (await state(g.id)).numbers_called_count, { message: 'one ball taken back' }).toBe(37)
    // With the last ball gone the same ten numbers are a valid claim.
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Confirm winner' })).toBeVisible()
    expect((await state(g.id)).paused_for_validation).toBe(true)
  })
}

test('"Starting the check" is shown, and taps wait for it, while the server is slow', async ({ page }) => {
  for (const size of [OPENED.saf2, OPENED.up2, FOLDED.foldUp]) {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    let release: () => void = () => undefined
    const gate = new Promise<void>((r) => (release = r))
    await page.route('**/host/**', async (route) => {
      if (route.request().method() === 'POST') await gate
      await route.continue()
    })
    await openGame(page, g, size)
    await button(page, 'Check claim').click()
    const heading = page.locator('h2').locator('visible=true').filter({ hasText: /Starting the check|Tap the numbers/ }).first()
    await expect(heading, `${size.join('x')}: says so while the server starts the check`).toHaveText(/Starting the check/)
    const grid = page.locator('[aria-busy="true"]').locator('visible=true').first()
    await expect(grid).toBeVisible()
    expect(Number(await grid.evaluate((e) => getComputedStyle(e).opacity)), 'the squares are dimmed').toBeLessThan(1)
    expect(await page.locator('[aria-pressed]:not([disabled])').locator('visible=true').count(), 'no square can be tapped yet').toBe(0)
    release()
    await expect(heading).toHaveText(/Tap the numbers as they are read out/)
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
    await page.unroute('**/host/**')
  }
})

test.describe('dialogs stay clear of the fold', () => {
  // Sideways the dialog sits in the left half; upright and folded it is centred.
  async function expectDialog(page: import('@playwright/test').Page, label: string): Promise<void> {
    const soft = expect.configure({ soft: true })
    for (const key of ['saf2', 'home', 'up2'] as const) {
      await resize(page, OPENED[key])
      const [w, h] = OPENED[key]
      const box = await dialogBox(page)
      const where = `${label} at ${w}x${h}`
      soft(box.top, `${where}: top inside the page`).toBeGreaterThanOrEqual(0)
      soft(box.bottom, `${where}: bottom inside the page`).toBeLessThanOrEqual(h)
      soft(box.left, `${where}: left inside the page`).toBeGreaterThanOrEqual(0)
      if (w >= 800) {
        soft(box.right, `${where}: stays left of the fold (${FOLD})`).toBeLessThanOrEqual(FOLD)
      } else {
        soft(Math.abs((box.left + box.right) / 2 - w / 2), `${where}: centred`).toBeLessThanOrEqual(1)
      }
    }
  }

  test('winner, post win, winners sheet, undo and end game', async ({ page }) => {
    await setGame(1, 38, 0)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf2)
    await claimAndCheck(page, g, await lastCalled(g, 5))
    await expectDialog(page, 'the winner dialog')
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm winner' }).click()
    await expect(page.getByRole('dialog').getByRole('button', { name: /^Continue to/ })).toBeVisible()
    await expectDialog(page, 'the post-win dialog')
    await page.getByRole('dialog').getByRole('button', { name: /stay paused/i }).click()
    await button(page, /Winners & prizes/).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expectDialog(page, 'the winners sheet')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await button(page, /^Continue to/).click()
    await expect.poll(async () => (await state(g.id)).paused_for_validation).toBe(false)
    await button(page, 'Undo last call').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expectDialog(page, 'the undo dialog')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await button(page, 'End game').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expectDialog(page, 'the end game dialog')
  })

  test('manual snowball win', async ({ page }) => {
    await setGame(3, 18, 0)
    const g = await gameByNumber(3)
    await openGame(page, g, OPENED.saf2)
    await button(page, 'Manual snowball win').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expectDialog(page, 'the manual snowball dialog')
  })
})
