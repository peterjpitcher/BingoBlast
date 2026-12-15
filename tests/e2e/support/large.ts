// Tablets, laptops and desktops: the split view is two equal columns up to 1120px,
// and nothing may overlap or run off.
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { gameByNumber, setGame } from './db'
import { measure, openGame, resize } from './host'

const CHECK_RENDER = fileURLToPath(new URL('../../../scripts/check-render.js', import.meta.url))

/** Laptops and desktops, checked in Chromium. */
export const LARGE_CHROMIUM = [
  [1440, 900],
  [1280, 720],
  [1024, 768],
] as const

/** Tablets, checked in WebKit like the phone. */
export const LARGE_WEBKIT = [
  [820, 1180],
  [744, 1133],
  [1133, 744],
] as const

const STATES = [
  { label: 'the long-prize game, calling', game: 2 as const, called: 64, stage: 2 },
  { label: 'a snowball inside the jackpot window', game: 3 as const, called: 18, stage: 0 },
]

export async function checkLargeSizes(page: Page, sizes: ReadonlyArray<readonly [number, number]>): Promise<void> {
  const soft = expect.configure({ soft: true })
  for (const s of STATES) {
    await setGame(s.game, s.called, s.stage)
    await openGame(page, await gameByNumber(s.game), sizes[0])
    await page.addScriptTag({ path: CHECK_RENDER })
    for (const size of sizes) {
      await resize(page, size)
      const where = `${s.label} at ${size.join('x')}`
      await soft
        .poll(
          async () => {
            const m = await measure(page)
            const out: string[] = []
            if (m.page > 0) out.push(`the page scrolls by ${m.page}px`)
            if (m.over > 0) out.push(`the control pane scrolls by ${m.over}px`)
            if (m.last !== null && m.last > m.limit + 0.5) out.push(`square 90 ends at ${m.last}px, below ${m.limit}px`)
            if (m.off.length) out.push(`buttons off the screen: ${m.off.join(', ')}`)
            if (m.cut.length) out.push(`cut off: ${m.cut.join(', ')}`)
            return out
          },
          { message: `${where}: nothing runs off`, timeout: 20_000, intervals: [100, 250, 500, 1000] },
        )
        .toEqual([])
      const report = (await page.evaluate(() => (window as unknown as { checkRender: (o: { floorPx: number }) => { overlaps: unknown[]; badText: string[] } }).checkRender({ floorPx: 13 }))) as {
        overlaps: unknown[]
        badText: string[]
      }
      soft(report.overlaps, `${where}: nothing overlaps`).toEqual([])
      soft(report.badText, `${where}: no undefined, NaN or Invalid Date`).toEqual([])
    }
  }
}
