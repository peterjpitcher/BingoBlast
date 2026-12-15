// Slice 3, "Done when": the claim states, in the control pane, at every opened size.
import { test, expect } from './support/fixtures'
import { gameByNumber, setGame, state, svc, winnerRows } from './support/db'
import { button, claimAndCheck, claimPane, expectLayout, lastCalled, notCalled, openGame, OPENED, startClaim, tap, verdict } from './support/host'

test.describe('a claim, in the pane', () => {
  test('being tapped (Two Lines)', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    await startClaim(page, g)
    await tap(page, await lastCalled(g, 6))
    await expectLayout(page, 'a claim being tapped')
  })

  test('being tapped (Full House, the long prize)', async ({ page }) => {
    await setGame(2, 64, 2)
    const g = await gameByNumber(2)
    await openGame(page, g, OPENED.saf1)
    await startClaim(page, g)
    await tap(page, await lastCalled(g, 15))
    await expectLayout(page, 'a Full House claim being tapped')
  })

  test('refused with one wrong number', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    const wrong = (await notCalled(g))[0]
    await claimAndCheck(page, g, [...(await lastCalled(g, 9)), wrong])
    await expect(verdict(page)).toHaveText('Not a valid claim')
    await expect(claimPane(page)).toContainText(`Numbers not called: ${wrong}`, { useInnerText: true })
    expect((await state(g.id)).paused_for_validation).toBe(true)
    await expectLayout(page, 'a claim refused with one wrong number')
  })

  test('refused with six wrong numbers', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    const wrong = (await notCalled(g)).slice(0, 6)
    await claimAndCheck(page, g, [...(await lastCalled(g, 4)), ...wrong])
    await expect(verdict(page)).toHaveText('Not a valid claim')
    await expect(claimPane(page)).toContainText(`Numbers not called: ${wrong.join(' ')}`, { useInnerText: true })
    await expectLayout(page, 'a claim refused with six wrong numbers')
  })

  test('missing the last ball', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    const last = await lastCalled(g, 11)
    await claimAndCheck(page, g, last.slice(0, 10))
    await expect(verdict(page)).toHaveText('The last number is not in this claim')
    await expect(button(page, /^Yes: undo \d+ and check again/)).toBeVisible()
    await expectLayout(page, 'a claim missing the last ball')
  })

  test('too late', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    await claimAndCheck(page, g, (await lastCalled(g, 11)).slice(0, 10))
    await button(page, /No: reject as late/).click()
    await expect(verdict(page)).toHaveText('Too late')
    await expectLayout(page, 'a claim rejected as late')
  })

  test('valid, with the winner box closed', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    await claimAndCheck(page, g, await lastCalled(g, 10))
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
    await expect(verdict(page)).toHaveText('Valid claim')
    await expectLayout(page, 'a valid claim')
  })
})

test.describe('after a win', () => {
  test('stage won', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    await claimAndCheck(page, g, await lastCalled(g, 10))
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm winner' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /stay paused/i }).click()
    await expect(button(page, /^Continue to Full House/)).toBeVisible()
    expect(await winnerRows(g.id)).toHaveLength(1)
    await expectLayout(page, 'stage won')
  })

  test('paused with no winner', async ({ page }) => {
    await setGame(1, 38, 1)
    const g = await gameByNumber(1)
    await openGame(page, g, OPENED.saf1)
    await claimAndCheck(page, g, await lastCalled(g, 10))
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm winner' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /stay paused/i }).click()
    await expect(button(page, /^Continue to Full House/)).toBeVisible()
    // The winner is voided from the winners sheet in real life; here the row is voided directly.
    const { error } = await svc().from('winners').update({ is_void: true }).eq('game_id', g.id)
    expect(error).toBeNull()
    await page.reload()
    await openGame(page, g, OPENED.saf1)
    await expect(button(page, /Resume calling|Resume/)).toBeVisible()
    await expectLayout(page, 'paused with no winner')
  })
})
