// Slice 1: a snowball Full House inside the jackpot window must never be saved as
// an ordinary win because the jackpot figure had not loaded. Confirm winner stays
// off until the jackpot question can be asked.
import type { Page, Route } from '@playwright/test'
import { test, expect } from './support/fixtures'
import { gameByNumber, setGame, svc, winnerRows, type GameRef } from './support/db'
import { claimAndCheck, lastCalled, openGame, OPENED } from './support/host'

const POTS = '**/rest/v1/snowball_pots**'

/** Holds every request for the jackpot figure until `release()`, or refuses them all. */
async function withholdPot(page: Page, how: 'hold' | 'fail'): Promise<{ release: () => Promise<void>; hits: () => number }> {
  const held: Route[] = []
  let open = false
  let hits = 0
  await page.route(POTS, async (route) => {
    hits += 1
    if (open) return route.continue()
    if (how === 'fail') return route.abort()
    held.push(route)
  })
  return {
    hits: () => hits,
    release: async () => {
      open = true
      for (const r of held.splice(0)) await r.continue().catch(() => undefined)
    },
  }
}

async function winnerBox(page: Page, game: GameRef, count: number): Promise<void> {
  await claimAndCheck(page, game, await lastCalled(game, count))
}

const dialog = (page: Page) => page.getByRole('dialog')

test.describe('a snowball Full House while the jackpot figure is not known', () => {
  test('held open: Confirm winner stays off until the question can be asked', async ({ page }) => {
    await setGame(3, 18, 0)
    const g = await gameByNumber(3)
    const pot = await withholdPot(page, 'hold')
    await openGame(page, g, OPENED.saf1)
    await winnerBox(page, g, 15)

    const confirm = dialog(page).getByRole('button', { name: 'Confirm winner' })
    await expect(dialog(page).getByText(/still loading\. Wait for it/)).toBeVisible()
    await expect(confirm).toBeDisabled()
    await expect(dialog(page).getByRole('button', { name: /^Eligible for jackpot/ })).toHaveCount(0)
    expect(pot.hits(), 'the page did ask for the figure').toBeGreaterThan(0)

    // Even a forced tap must not save an ordinary win.
    await confirm.click({ force: true, timeout: 2000 }).catch(() => undefined)
    expect(await winnerRows(g.id), 'nothing recorded while the figure is unknown').toHaveLength(0)

    await pot.release()
    await expect(dialog(page).getByRole('button', { name: /^Eligible for jackpot/ })).toBeVisible()
    await dialog(page).getByRole('button', { name: /^Eligible for jackpot/ }).click()
    await expect(confirm).toBeEnabled()
    await confirm.click()
    await expect.poll(async () => (await winnerRows(g.id)).length).toBe(1)
    const [row] = await winnerRows(g.id)
    expect(row.is_snowball_jackpot).toBe(true)
    expect(row.jackpot_share_pence).toBe(20000)
  })

  test('refused: the same, and it recovers when the figure comes back', async ({ page }) => {
    await setGame(3, 18, 0)
    const g = await gameByNumber(3)
    const pot = await withholdPot(page, 'fail')
    await openGame(page, g, OPENED.saf1)
    await winnerBox(page, g, 15)

    const confirm = dialog(page).getByRole('button', { name: 'Confirm winner' })
    await expect(dialog(page).getByText(/still loading\. Wait for it/)).toBeVisible()
    await expect(confirm).toBeDisabled()

    await pot.release()
    // The screen asks again by itself; no reload.
    await expect(dialog(page).getByRole('button', { name: /^Not eligible/ })).toBeVisible({ timeout: 60_000 })
    await dialog(page).getByRole('button', { name: /^Not eligible/ }).click()
    await expect(confirm).toBeEnabled()
    await confirm.click()
    await expect.poll(async () => (await winnerRows(g.id)).length).toBe(1)
    expect((await winnerRows(g.id))[0].is_snowball_jackpot).toBe(false)
  })
})

test.describe('the controls', () => {
  test('the figure loads normally: the question is asked at once', async ({ page }) => {
    await setGame(3, 18, 0)
    const g = await gameByNumber(3)
    await openGame(page, g, OPENED.saf1)
    await winnerBox(page, g, 15)
    await expect(dialog(page).getByRole('button', { name: /^Eligible for jackpot/ })).toBeVisible()
    await expect(dialog(page).getByText(/still loading\. Wait for it/)).toHaveCount(0)
    await dialog(page).getByRole('button', { name: /^Eligible for jackpot/ }).click()
    await dialog(page).getByRole('button', { name: 'Confirm winner' }).click()
    await expect.poll(async () => (await winnerRows(g.id)).length).toBe(1)
    expect((await winnerRows(g.id))[0].is_snowball_jackpot).toBe(true)
  })

  test('an ordinary game is never held up by the jackpot figure', async ({ page }) => {
    await setGame(1, 38, 0)
    const g = await gameByNumber(1)
    await withholdPot(page, 'hold')
    await openGame(page, g, OPENED.saf1)
    await winnerBox(page, g, 5)
    await expect(dialog(page).getByRole('button', { name: 'Confirm winner' })).toBeEnabled()
    await expect(dialog(page).getByText(/still loading\. Wait for it/)).toHaveCount(0)
    await dialog(page).getByRole('button', { name: 'Confirm winner' }).click()
    await expect.poll(async () => (await winnerRows(g.id)).length).toBe(1)
  })

  test('a snowball with no pot linked is not held up either', async ({ page }) => {
    await setGame(3, 18, 0)
    const g = await gameByNumber(3)
    const pot = (await svc().from('games').select('snowball_pot_id').eq('id', g.id).single()).data?.snowball_pot_id as string
    await svc().from('games').update({ snowball_pot_id: null }).eq('id', g.id).select('id')
    try {
      await openGame(page, g, OPENED.saf1)
      await winnerBox(page, g, 15)
      await expect(dialog(page).getByRole('button', { name: 'Confirm winner' })).toBeEnabled()
      await expect(dialog(page).getByText(/still loading\. Wait for it/)).toHaveCount(0)
    } finally {
      await svc().from('games').update({ snowball_pot_id: pot }).eq('id', g.id).select('id')
    }
  })
})
