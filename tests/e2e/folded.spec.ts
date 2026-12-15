// Slice 3, rule 1: folded, the screen must look exactly as it did before the split
// view, apart from the sign out icon (hidden, not removed, in the pictures).
//
// The baseline pictures in tests/e2e/baseline/folded/ were taken from a build of
// 2b4bde9, the commit before the split view. Never refresh them from any other
// build: a baseline taken from the code under test compares it with itself. To
// retake them, build 2b4bde9 with VERCEL_GIT_COMMIT_SHA set to its full hash, serve
// it, and run:
//   E2E_BASE_URL=http://localhost:<port> npx playwright test folded --update-snapshots
// The check below refuses to write a picture from anything else.
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { test, expect } from './support/fixtures'
import { gameByNumber, setGame, state, svc, type GameRef } from './support/db'
import { button, FOLDED, lastCalled, notCalled, openGame, resize, tap, startClaim } from './support/host'

const BASELINE_COMMIT = '2b4bde94647061f6e633990246e8fab5ab453961'
const HIDE_SIGN_OUT = fileURLToPath(new URL('./support/hide-sign-out.css', import.meta.url))

type Size = readonly [number, number]
const UP: Size = FOLDED.foldUp
const THREE = [FOLDED.foldUp, FOLDED.foldSide, FOLDED.homeFoldUp] as const

test.beforeAll(async ({}, testInfo) => {
  if (!['all', 'changed'].includes(testInfo.config.updateSnapshots)) return
  const base = testInfo.project.use.baseURL
  const built = (await (await fetch(`${base}/api/build`)).json()) as { build: string }
  if (built.build !== BASELINE_COMMIT) {
    throw new Error(
      `Refusing to rewrite the folded baselines: ${base} serves build "${built.build}", not ${BASELINE_COMMIT} (2b4bde9). ` +
        'Rewriting them from the code under test would compare it with itself.',
    )
  }
})

/** Takes one picture per size, then puts the page back to the folded phone. */
async function shoot(page: Page, name: string, sizes: readonly Size[], opts: { fullPage?: boolean } = {}): Promise<void> {
  const soft = expect.configure({ soft: true })
  for (const size of sizes) {
    await resize(page, size)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())
    await soft(page).toHaveScreenshot(['folded', `${name}-${size[0]}x${size[1]}.png`], { stylePath: HIDE_SIGN_OUT, fullPage: opts.fullPage })
  }
  await resize(page, UP)
}

/** Opens a game folded, ready for a scenario. */
async function begin(page: Page, game: 1 | 2 | 3, called: number, stage: number): Promise<{ g: GameRef; calls: number[]; wrong: number[] }> {
  await setGame(game, called, stage)
  const g = await gameByNumber(game)
  await openGame(page, g, UP)
  return { g, calls: called ? (await state(g.id)).called_numbers : [], wrong: await notCalled(g) }
}

const SIX = [FOLDED.foldUp, FOLDED.foldSide, FOLDED.homeFoldUp, FOLDED.homeFoldSide, FOLDED.twoWin, FOLDED.oldPhone] as const
const dialog = (page: Page) => page.getByRole('dialog').last()

test.describe('folded screens are unchanged', () => {
  test('calling a standard game, then a claim opened', async ({ page }) => {
    const { g } = await begin(page, 1, 38, 1)
    await shoot(page, 'calling-standard', SIX, { fullPage: true })
    await button(page, 'Check claim').click()
    await expect(page.getByRole('heading', { name: /Tap the numbers as they are read out/ })).toBeVisible()
    await expect.poll(async () => (await state(g.id)).claim_attempt_id).not.toBeNull()
    await shoot(page, 'claim-open', [FOLDED.foldUp, FOLDED.foldSide])
  })

  test('calling a snowball', async ({ page }) => {
    await begin(page, 3, 18, 0)
    await shoot(page, 'calling-snowball', SIX, { fullPage: true })
  })

  test('before the first ball', async ({ page }) => {
    await begin(page, 1, 0, 0)
    await shoot(page, 'before-first-ball', SIX, { fullPage: true })
  })

  test('a claim being tapped', async ({ page }) => {
    const { g } = await begin(page, 1, 38, 1)
    await startClaim(page, g)
    await tap(page, await lastCalled(g, 6))
    await shoot(page, 'claim-tapped', THREE)
  })

  test('a claim refused with one wrong number', async ({ page }) => {
    const { g, wrong } = await begin(page, 1, 38, 1)
    await startClaim(page, g)
    await tap(page, [...(await lastCalled(g, 9)), wrong[0]])
    await button(page, 'Check win').click()
    await expect(page.getByRole('heading', { name: 'Not a valid claim' })).toBeVisible()
    await shoot(page, 'claim-one-wrong', THREE)
  })

  test('a claim refused with six wrong numbers', async ({ page }) => {
    const { g, wrong } = await begin(page, 1, 38, 1)
    await startClaim(page, g)
    await tap(page, [...(await lastCalled(g, 4)), ...wrong.slice(0, 6)])
    await button(page, 'Check win').click()
    await expect(page.getByRole('heading', { name: 'Not a valid claim' })).toBeVisible()
    await shoot(page, 'claim-six-wrong', THREE)
  })

  test('a claim missing the last ball, then rejected as late', async ({ page }) => {
    const { g } = await begin(page, 1, 38, 1)
    await startClaim(page, g)
    await tap(page, (await lastCalled(g, 11)).slice(0, 10))
    await button(page, 'Check win').click()
    await expect(page.getByRole('heading', { name: 'The last number is not in this claim' })).toBeVisible()
    await shoot(page, 'claim-missing-last', THREE)
    await button(page, /No: reject as late/).click()
    await expect(page.getByRole('heading', { name: 'Too late' })).toBeVisible()
    await shoot(page, 'claim-too-late', THREE)
  })

  test('a valid claim, the winner recorded, and the stage won', async ({ page }) => {
    const { g } = await begin(page, 1, 38, 1)
    await startClaim(page, g)
    await tap(page, await lastCalled(g, 10))
    await button(page, 'Check win').click()
    await expect(dialog(page).getByRole('button', { name: 'Confirm winner' })).toBeVisible()
    await shoot(page, 'winner-box', THREE)
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Valid claim' })).toBeVisible()
    await shoot(page, 'claim-valid', THREE)
    await button(page, 'Record winner').click()
    await dialog(page).getByRole('button', { name: 'Confirm winner' }).click()
    await expect(dialog(page).getByRole('button', { name: /stay paused/i })).toBeVisible()
    await shoot(page, 'winner-recorded', THREE)
    await dialog(page).getByRole('button', { name: /stay paused/i }).click()
    await expect(button(page, /^Continue to Full House/)).toBeVisible()
    await shoot(page, 'stage-won', THREE)
  })

  test('paused with no claim', async ({ page }) => {
    const { g } = await begin(page, 1, 38, 1)
    const { error } = await svc().from('game_states').update({ paused_for_validation: true }).eq('game_id', g.id)
    expect(error).toBeNull()
    await expect(page.getByText('Checking a claim').locator('visible=true').first()).toBeVisible({ timeout: 60_000 })
    await shoot(page, 'paused', THREE)
  })

  test('on a break', async ({ page }) => {
    const { g } = await begin(page, 1, 38, 1)
    await button(page, 'Take a break').click()
    await expect.poll(async () => (await state(g.id)).on_break).toBe(true)
    await expect(button(page, 'Resume session')).toBeVisible()
    await shoot(page, 'break', THREE)
  })

  test('the undo, end game and winners boxes', async ({ page }) => {
    await begin(page, 1, 38, 1)
    await button(page, 'Undo last call').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await shoot(page, 'undo-box', THREE)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await button(page, 'End game').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await shoot(page, 'end-game-box', THREE)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await button(page, /Winners & prizes/).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await shoot(page, 'winners-sheet', THREE)
  })

  test('the manual snowball box', async ({ page }) => {
    await begin(page, 3, 18, 0)
    await button(page, 'Manual snowball win').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await shoot(page, 'manual-snowball-box', THREE)
  })
})
