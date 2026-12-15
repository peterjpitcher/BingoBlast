// Slice 3, "Done when": on a break, measured both ways, for a standard game and a
// snowball at Full House. The first checks only measured a break taken after a win,
// and missed a 21 to 29px overflow on a break taken mid-calling.
import { test, expect } from './support/fixtures'
import { gameByNumber, setGame, state } from './support/db'
import { button, claimAndCheck, expectLayout, lastCalled, openGame, OPENED } from './support/host'
import type { Page } from '@playwright/test'

/** Opened, the gold strip is hidden and the disabled Next number button says it instead. */
async function expectBreakWording(page: Page): Promise<void> {
  const says = page.getByText('On break · calling paused').locator('visible=true')
  await expect(says).toHaveCount(1)
  await expect(page.getByRole('button', { name: /On break · calling paused/ }).locator('visible=true').first()).toBeDisabled()
  await expect(button(page, 'Resume session')).toBeVisible()
}

test.describe('on a break, taken mid-calling', () => {
  test('a standard game', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    await button(page, 'Take a break').click()
    await expect.poll(async () => (await state(g.id)).on_break).toBe(true)
    await expectBreakWording(page)
    await expectLayout(page, 'a standard game on a break taken mid-calling')
  })

  test('a snowball at Full House', async ({ page }) => {
    await setGame(3, 18, 0)
    const g = await gameByNumber(3)
    await openGame(page, g, OPENED.saf1)
    await button(page, 'Take a break').click()
    await expect.poll(async () => (await state(g.id)).on_break).toBe(true)
    await expectBreakWording(page)
    await expectLayout(page, 'a snowball on a break taken mid-calling')
  })
})

test.describe('on a break, taken after a win (Continue and take a break)', () => {
  test('a standard game, after Two Lines', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    await claimAndCheck(page, g, await lastCalled(g, 10))
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm winner' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Continue and take a break' }).click()
    await expect.poll(async () => (await state(g.id)).on_break).toBe(true)
    expect((await state(g.id)).current_stage_index).toBe(2)
    await expectBreakWording(page)
    await expectLayout(page, 'a standard game on a break taken after a win')
  })

  test('a snowball, after the Full House win, which breaks into the next game', async ({ page }) => {
    await setGame(3, 18, 0)
    const g = await gameByNumber(3)
    await openGame(page, g, OPENED.saf1)
    await claimAndCheck(page, g, await lastCalled(g, 15))
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: /^Eligible for jackpot/ }).click()
    await dialog.getByRole('button', { name: 'Confirm winner' }).click()
    await dialog.getByRole('button', { name: 'Take a break', exact: true }).click()
    // The last stage of a game has nowhere to break into but the next game.
    const next = await gameByNumber(4)
    await page.waitForURL(`**/host/${next.session_id}/${next.id}`)
    await expect.poll(async () => (await state(next.id)).on_break).toBe(true)
    await page.locator('header h1').waitFor()
    await expectBreakWording(page)
    await expectLayout(page, 'the next game on a break after a snowball win', { square: false })
  })
})
