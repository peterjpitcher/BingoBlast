// Slice 3, "Done when": at every opened size the halves meet on the fold, nothing
// scrolls, the board clears the home bar and every button is whole and 44px high.
// Each test puts a game in one state, then sweeps the seven sizes the simulator reported.
import { test, expect } from './support/fixtures'
import { gameByNumber, setGame } from './support/db'
import { button, expectLayout, openGame, OPENED } from './support/host'

test.describe('calling', () => {
  test('a standard game', async ({ page }) => {
    await setGame(1, 38, 1)
    await openGame(page, await gameByNumber(1), OPENED.saf1)
    await expectLayout(page, 'calling a standard game')
  })

  test('a game whose prize is "4 Tickets to Music Bingo"', async ({ page }) => {
    await setGame(2, 64, 2)
    await openGame(page, await gameByNumber(2), OPENED.saf1)
    await expect(page.getByText('4 Tickets to Music Bingo').locator('visible=true').first()).toBeVisible()
    await expectLayout(page, 'calling the long-prize game')
  })

  test('a snowball at Full House, with Manual snowball win showing', async ({ page }) => {
    await setGame(3, 18, 0)
    await openGame(page, await gameByNumber(3), OPENED.saf1)
    await expect(button(page, 'Manual snowball win')).toBeVisible()
    await expectLayout(page, 'calling a snowball inside the jackpot window')
  })

  test('a snowball after the jackpot window has closed', async ({ page }) => {
    await setGame(3, 64, 0)
    await openGame(page, await gameByNumber(3), OPENED.saf1)
    await expectLayout(page, 'calling a snowball after the window')
  })

  test('before the first ball', async ({ page }) => {
    await setGame(1, 0, 0)
    await openGame(page, await gameByNumber(1), OPENED.saf1)
    await expect(button(page, /Call the first number/)).toBeVisible()
    await expectLayout(page, 'before the first ball', { square: false })
  })
})
