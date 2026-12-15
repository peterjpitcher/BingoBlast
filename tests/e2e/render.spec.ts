// Slice 3 and slice 1's "checkRender" pass: readable text and no "undefined",
// "NaN" or "Invalid Date", at three opened sizes. Anything unreadable that is not
// also unreadable on the folded screen is a fault of the split view.
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { test, expect } from './support/fixtures'
import { gameByNumber, setGame } from './support/db'
import { button, FOLDED, lastCalled, openGame, OPENED, resize, startClaim, tap } from './support/host'

const CHECK_RENDER = fileURLToPath(new URL('../../scripts/check-render.js', import.meta.url))

interface Report {
  smallText: Array<{ text: string; px: number }>
  overlaps: Array<{ a: string; b: string }>
  badText: string[]
  lowContrast: Array<{ text: string; ratio: number }>
}

declare global {
  interface Window {
    checkRender: (options: { floorPx: number }) => unknown
  }
}

async function render(page: Page): Promise<Report> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
  return (await page.evaluate(() => window.checkRender({ floorPx: 13 }))) as Report
}

const SIZES = [OPENED.saf1, OPENED.home, OPENED.up1] as const

const STATES: Array<{ label: string; game: 1 | 2 | 3; called: number; stage: number; enter?: (page: Page) => Promise<void> }> = [
  { label: 'calling a standard game', game: 1, called: 38, stage: 1 },
  { label: 'calling the long-prize game', game: 2, called: 64, stage: 2 },
  { label: 'a snowball inside the jackpot window', game: 3, called: 18, stage: 0 },
  { label: 'before the first ball', game: 1, called: 0, stage: 0 },
  {
    label: 'on a break',
    game: 1,
    called: 38,
    stage: 1,
    enter: async (page) => {
      await button(page, 'Take a break').click()
      await expect(button(page, 'Resume session')).toBeVisible()
    },
  },
]

for (const s of STATES) {
  test(`checkRender: ${s.label}`, async ({ page }) => {
    await setGame(s.game, s.called, s.stage)
    const g = await gameByNumber(s.game)
    await openGame(page, g, FOLDED.foldUp)
    await page.addScriptTag({ path: CHECK_RENDER })
    await s.enter?.(page)

    // What the folded screen already gets wrong is not the split view's doing.
    const folded = await render(page)
    expect(folded.badText, 'folded: no undefined, NaN or Invalid Date').toEqual([])
    const alreadyLow = new Set(folded.lowContrast.map((l) => l.text))

    for (const size of SIZES) {
      await resize(page, size)
      const r = await render(page)
      const where = `${s.label} at ${size.join('x')}`
      expect.soft(r.badText, `${where}: no undefined, NaN or Invalid Date`).toEqual([])
      expect.soft(
        r.lowContrast.filter((l) => !alreadyLow.has(l.text)),
        `${where}: text that cannot be read and is not also unreadable folded`,
      ).toEqual([])
    }
  })
}

test('checkRender: a claim being tapped', async ({ page }) => {
  await setGame(1, 38, 1)
  const g = await gameByNumber(1)
  await openGame(page, g, OPENED.saf1)
  await page.addScriptTag({ path: CHECK_RENDER })
  await startClaim(page, g)
  await tap(page, await lastCalled(g, 4))
  for (const size of SIZES) {
    await resize(page, size)
    const r = await render(page)
    const where = `a claim being tapped at ${size.join('x')}`
    expect.soft(r.badText, `${where}: no undefined, NaN or Invalid Date`).toEqual([])
    // The folded claim is a sheet, drawn from the same header and footer: nothing there is unreadable either.
    expect.soft(r.lowContrast, `${where}: text that cannot be read`).toEqual([])
  }
})
