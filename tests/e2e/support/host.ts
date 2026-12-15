// What the specs share: the sizes, how to measure the two panes, and the claim flow.
import { expect, type Locator, type Page } from '@playwright/test'
import { state, type GameRef } from './db'

/** The fold, in CSS pixels from the page's left edge (sideways) or bottom edge (upright). Not "half". */
export const FOLD = 475.5
/** The home bar is drawn over the page, so the board must end this far above the bottom. */
export const HOME_BAR = 34

/** Every size the Duo's simulator reported, opened. The key says how it was held and opened. */
export const OPENED = {
  saf1: [951, 585], // sideways, Safari, one tab
  saf2: [951, 537], // sideways, Safari, two or more tabs
  home: [867, 587], // sideways, from the Home Screen icon (the strip takes 84 off the right)
  homeTall: [867, 669], // the same, a taller page
  up1: [669, 867], // upright, Safari, one tab
  up2: [669, 819], // upright, Safari, two or more tabs
  upHome: [669, 869], // upright, from the icon
} as const satisfies Record<string, readonly [number, number]>
export type OpenedKey = keyof typeof OPENED
export const OPENED_KEYS = Object.keys(OPENED) as OpenedKey[]

/** Smallest board square (width x height) at each size, from the spec's table. */
export const SMALLEST_SQUARE: Record<OpenedKey, readonly [number, number]> = {
  saf1: [41, 46],
  saf2: [41, 40],
  home: [33, 46],
  homeTall: [33, 55],
  up1: [60, 41],
  up2: [60, 41],
  upHome: [60, 41],
}

/** Folded and part-folded sizes. */
export const FOLDED = {
  foldUp: [382, 580],
  foldSide: [594, 368],
  homeFoldUp: [382, 678],
  homeFoldSide: [594, 466],
  twoWin: [385, 571],
  oldPhone: [390, 844],
} as const satisfies Record<string, readonly [number, number]>

export async function resize(page: Page, size: readonly [number, number]): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] })
  // Two frames, so a media query change has reached React before anything is read.
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
}

/** True once a visible button has React attached, so a click will do something. */
async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x as HTMLElement).offsetParent !== null)
    return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps'))
  })
}

/** Opens a game's host screen and waits until it can be used. */
export async function openGame(page: Page, game: GameRef, size?: readonly [number, number]): Promise<void> {
  if (size) await page.setViewportSize({ width: size[0], height: size[1] })
  await page.goto(`/host/${game.session_id}/${game.id}`)
  await page.locator('header h1').waitFor()
  await hydrated(page)
  // The screen draws its controls straight away, then fills in the winners and the pot.
  await expect(page.getByRole('button', { name: /Winners & prizes/ }).first()).toBeVisible()
}

export const button = (page: Page, name: string | RegExp): Locator => page.getByRole('button', { name }).locator('visible=true').first()

export interface Measure {
  /** How far the page scrolls (0 is none). */
  page: number
  /** The fold: from the left edge sideways, from the bottom edge upright. */
  seam: number
  /** How far the control pane would have to scroll (0 is none). */
  over: number
  /** Smallest board square, or null where there is no board (before the first ball). */
  cell: [number, number] | null
  /** Where square 90 ends, and the limit it must end above. */
  last: number | null
  limit: number
  /** Buttons off the screen, under 44px high, or with their text cut off. */
  off: string[]
  small: string[]
  cut: string[]
}

/** The real two-pane layout, measured the way the spec describes. */
export function measure(page: Page): Promise<Measure> {
  return page.evaluate((homeBar) => {
    const r = (e: Element): DOMRect => e.getBoundingClientRect()
    const W = innerWidth
    const H = innerHeight
    const board = document.querySelector('[aria-label="Numbers 1 to 90"]')
    const sec = board?.parentElement ?? document.querySelector('section[aria-label="Called numbers"]')
    if (!sec || !sec.previousElementSibling) throw new Error('The two panes are not on the page: is this a split size?')
    const left = sec.previousElementSibling as HTMLElement
    const wide = W >= 800
    const sr = r(sec)
    const lr = r(left)
    const cells = board ? [...board.children].map(r) : []
    const safeBottom = H - homeBar
    const buttons = [...left.querySelectorAll('button')]
      .filter((b) => (b as HTMLElement).offsetParent !== null)
      .map((b) => ({ n: ((b as HTMLElement).innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30), r: r(b) }))
    const lim = wide ? safeBottom : lr.bottom
    // During a claim the part that may scroll is the first div inside its section.
    const scroller = left.querySelector('section') ? left.querySelector('section > div') ?? left : left
    // A prize may take two lines (line-clamp-2); a third is cut. Chromium reports a
    // clamped box's scrollHeight 3px taller than its one line of text (the font's own
    // ascent and descent), so a clamped box is judged by how many lines its text has.
    const lines = (e: Element): number => {
      const range = document.createRange()
      range.selectNodeContents(e)
      return new Set([...range.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top / 4))).size
    }
    const cut = [...left.querySelectorAll('.line-clamp-2,button,.truncate')]
      .filter((e) => {
        if ((e as HTMLElement).offsetParent === null) return false
        if (e.scrollWidth > e.clientWidth + 1) return true
        return e.classList.contains('line-clamp-2') ? lines(e) > 2 : e.scrollHeight > e.clientHeight + 1
      })
      .map((e) => (e as HTMLElement).innerText.slice(0, 24))
    return {
      page: document.documentElement.scrollHeight - H,
      seam: wide ? sr.left : H - sr.top,
      over: scroller.scrollHeight - scroller.clientHeight,
      cell: cells.length ? ([Math.min(...cells.map((c) => c.width)), Math.min(...cells.map((c) => c.height))] as [number, number]) : null,
      last: cells.length ? cells[89].bottom : null,
      limit: safeBottom,
      off: buttons.filter((b) => b.r.bottom > lim + 0.5 || b.r.top < 0).map((b) => b.n),
      small: buttons.filter((b) => b.r.height < 43.5).map((b) => b.n),
      cut,
    }
  }, HOME_BAR)
}

/** Everything the spec says must hold at an opened size, as plain sentences. Empty means all good. */
export function problems(m: Measure, key: OpenedKey, opts: { square?: boolean } = {}): string[] {
  const out: string[] = []
  if (m.page > 0) out.push(`the page scrolls by ${m.page}px`)
  if (Math.abs(m.seam - FOLD) > 0.05) out.push(`the fold is ${m.seam}px from the edge, not ${FOLD}px`)
  if (m.over > 0) out.push(`the control pane scrolls by ${m.over}px`)
  if (m.last !== null && m.last > m.limit + 0.5) out.push(`square 90 ends at ${m.last}px, below the ${m.limit}px limit`)
  if (m.off.length) out.push(`buttons off the screen: ${m.off.join(', ')}`)
  if (m.small.length) out.push(`buttons under 44px high: ${m.small.join(', ')}`)
  if (m.cut.length) out.push(`cut off: ${m.cut.join(', ')}`)
  if (opts.square !== false && m.cell) {
    const [w, h] = SMALLEST_SQUARE[key]
    if (Math.abs(m.cell[0] - w) > 1 || Math.abs(m.cell[1] - h) > 1) {
      out.push(`smallest square is ${m.cell[0].toFixed(1)} x ${m.cell[1].toFixed(1)}, the spec says ${w} x ${h}`)
    }
  }
  return out
}

/**
 * Sweeps every opened size and checks the layout at each. A failure at one size
 * is reported without stopping the rest, and each size is waited for until the
 * layout has settled, so a slow machine is not mistaken for a broken page.
 */
export async function expectLayout(page: Page, label: string, opts: { sizes?: OpenedKey[]; square?: boolean } = {}): Promise<void> {
  const soft = expect.configure({ soft: true })
  for (const key of opts.sizes ?? OPENED_KEYS) {
    await resize(page, OPENED[key])
    await soft
      .poll(async () => problems(await measure(page), key, opts), {
        message: `${label} at ${OPENED[key].join('x')} (${key})`,
        timeout: 20_000,
        intervals: [100, 250, 500, 1000],
      })
      .toEqual([])
  }
}

// ---- Claims ---------------------------------------------------------------

/** Taps Check claim and waits for the server to have started the check. Returns the claim attempt id. */
export async function startClaim(page: Page, game: GameRef): Promise<string> {
  await button(page, 'Check claim').click()
  await expect(page.getByRole('heading', { name: /Tap the numbers as they are read out/ })).toBeVisible()
  let id: string | null = null
  await expect
    .poll(async () => {
      id = (await state(game.id)).claim_attempt_id
      return id
    })
    .not.toBeNull()
  return id as unknown as string
}

/** Taps squares in the claim, waiting for each to show as pressed. */
export async function tap(page: Page, numbers: number[]): Promise<void> {
  for (const n of numbers) {
    const square = page.getByRole('button', { name: new RegExp(`^${n},`) }).locator('visible=true').first()
    await square.click()
    await expect(square).toHaveAttribute('aria-pressed', 'true')
  }
}

/** The numbers currently shown as tapped, wherever the claim is drawn. */
export function tapped(page: Page): Promise<number[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[aria-pressed="true"]')]
      .filter((e) => (e as HTMLElement).offsetParent !== null)
      .map((e) => Number((e as HTMLElement).innerText.trim().split(/\s+/)[0]))
      .sort((a, b) => a - b),
  )
}

export const sorted = (n: number[]): number[] => [...n].sort((a, b) => a - b)

/** The last `count` balls called, newest last. */
export async function lastCalled(game: GameRef, count: number): Promise<number[]> {
  return (await state(game.id)).called_numbers.slice(-count)
}

/** Numbers that have not been called. */
export async function notCalled(game: GameRef): Promise<number[]> {
  const called = new Set((await state(game.id)).called_numbers)
  return Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !called.has(n))
}

/** Where the topmost dialog sits, once it has stopped sliding or fading in. */
export function dialogBox(page: Page): Promise<{ left: number; right: number; top: number; bottom: number; width: number }> {
  return page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))
    const d = [...document.querySelectorAll('[role=dialog]')].at(-1)
    if (!d) throw new Error('No dialog is open')
    const r = d.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
  })
}

/** Taps Check claim, taps `numbers`, and taps Check win. Returns once the verdict is showing. */
export async function claimAndCheck(page: Page, game: GameRef, numbers: number[]): Promise<void> {
  await startClaim(page, game)
  await tap(page, numbers)
  await button(page, 'Check win').click()
  await expect.poll(async () => (await state(game.id)).claim_numbers?.length ?? 0, { message: 'the server has the claim' }).toBe(numbers.length)
}

/** The verdict heading in the claim pane or sheet. */
export const verdict = (page: Page): Locator =>
  page.locator('h2').locator('visible=true').filter({ hasText: /Not a valid claim|The last number is not in this claim|Too late|Valid claim/ }).first()

/** The claim, drawn in the control pane. */
export const claimPane = (page: Page): Locator => page.locator('section[aria-label="Check claim"]')
